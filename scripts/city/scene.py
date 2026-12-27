"""Merge OpenStreetMap and LoD2 into one scene (port of ``starter/baue.py``).

The geometry rules are those of the prototype:

- LoD2 models replace OSM outlines wherever they cover more than a quarter of the OSM outline; OSM addresses move to
  the LoD2 model. Only OSM buildings without LoD2 counterpart stay, with an estimated height and roof.
- Areas, ways, platforms and the two train paths are derived from OSM.
- Without official single trees, trees are measured (``natural=tree``, ``tree_row``) or placed by fixed random numbers
  (seed 4) in forests, scrub, green areas, residential gardens and along the rivers, never on buildings, roads, rails
  or water (the prototype's rules).
- With official single trees (``trees.py``, CC BY 4.0) these replace drawn trees and tree rows. A tree whose point lies
  in a building footprint is left out; next to a house the crown gets narrower. A tree from OSM (``natural=tree``)
  stays only without an official tree within :data:`OSM_TREE_RADIUS`. Drawn trees remain only in forest and scrub
  areas without any official tree; nothing is added in gardens, green areas, along roads or rivers.
- Plants and charging stations are no longer part of the scene; they come from the API. Charging stations are only
  counted as a check value.

All random numbers come from one :class:`random.Random` seeded with :data:`SEED`, drawn in the prototype's order, so
that the result is reproducible and equal to the prototype.
"""

from __future__ import annotations

import heapq
import math
import random
import re
from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field

from shapely import affinity, prepared
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.base import BaseGeometry
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

from .geo import EXTENT, Extent, quantize
from .lod2 import Lod2Building
from .trees import CROWN_BOTTOM_SHARE, CROWN_NARROWEST, OfficialTree, crown_radius
from .osm import OsmData, Relation, Tags, Way
from .underpass import Underpass, find_underpasses

SEED = 4
#: An OSM tree (``natural=tree``) stays only if no official tree stands within this radius (metres).
OSM_TREE_RADIUS = 5.0

Point2 = tuple[float, float]

#: ALKIS function of a bridge structure in the LoD2 models
BRIDGE_FUNCTION = '53001_1800'

#: Way widths in metres by ``highway`` value (prototype ``BR``).
HIGHWAY_WIDTH: dict[str, float] = {
    'secondary': 10,
    'tertiary': 9,
    'residential': 6,
    'unclassified': 6,
    'living_street': 6,
    'pedestrian': 5,
    'service': 3.6,
    'track': 3,
    'footway': 1.7,
    'path': 1.7,
    'cycleway': 2.2,
    'steps': 1.7,
}

#: Area kinds in drawing order (lowest first). The index is the code in the binary files.
AREA_KINDS: tuple[str, ...] = (
    'farmland',
    'meadow',
    'developed',
    'green',
    'parking',
    'forest',
    'scrub',
    'sand',
    'pitch',
    'pitch_grass',
    'pitch_hard',
    'water',
    'pool',
)

#: Waypoints of the two train paths (south to north and back), snapped to the nearest track node.
TRAIN_WAYPOINTS: tuple[tuple[Point2, ...], ...] = (
    ((-427, 2225), (318, 188), (632, -403), (1256, -1576)),
    ((1261, -1575), (476, -79), (266, 305), (-422, 2227)),
)

#: LoD2 ids (by suffix) with a fixed kind: the water tower and the two station buildings.
_WATER_TOWER_SUFFIX = '136959'
_STATION_SUFFIXES = ('_42978', '165928')


@dataclass
class Building:
    """A building of either source, positioned at ``(cx, cz)`` decimetres (representative point of the footprint).

    LoD2 buildings carry ``vertices`` (``(dx, dz, y)`` decimetres relative to the centre, ``y`` above ground) and
    ``faces`` (``(is_roof, vertex indices)``). OSM-only buildings carry either ``rects`` (rectangles
    ``(mx, mz, w, h, angle_tenths)`` in absolute decimetres, from which the engine builds gable roofs) or ``ring``
    (outline in absolute decimetres, flat or estimated roof).
    """

    source: str
    kind: str
    height: int
    cx: int
    cz: int
    street: str = ''
    number: str = ''
    address_source: str = ''
    vertices: list[tuple[int, int, int]] = field(default_factory=list)
    faces: list[tuple[bool, list[int]]] = field(default_factory=list)
    rects: list[tuple[int, int, int, int, int]] = field(default_factory=list)
    ring: list[tuple[int, int]] = field(default_factory=list)
    osm_id: str = ''
    #: LoD2 only, not written to the tiles: id of the model, for ``terrain.py``.
    lod2_id: str = ''


@dataclass
class Area:
    """A ground area of kind :data:`AREA_KINDS`, as a shapely polygon in metres."""

    kind: str
    polygon: Polygon


@dataclass
class WayLine:
    """A line feature: road kind ``S T R V A F``, rail ``G`` or water ``W`` (with ``width`` in decimetres)."""

    kind: str
    width: int
    points: list[Point2]


@dataclass
class Scene:
    """Result of :func:`build_scene`; everything in metres except where noted."""

    buildings: list[Building] = field(default_factory=list)
    areas: list[Area] = field(default_factory=list)
    ways: list[WayLine] = field(default_factory=list)
    platforms: list[Polygon] = field(default_factory=list)
    trains: list[list[tuple[int, int]]] = field(default_factory=list)
    trees: list[tuple[int, int, int]] = field(default_factory=list)
    #: Official single trees (CC BY 4.0) as ``(x, z, height, crown radius)`` in decimetres; written to ``trees/``
    official_trees: list[tuple[int, int, int, int]] = field(default_factory=list)
    silos: list[tuple[int, int, int]] = field(default_factory=list)
    chimneys: list[tuple[int, int]] = field(default_factory=list)
    #: Roads under railway bridges (underpass.py), written to trains.bin
    underpasses: list[Underpass] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def make_polygon(points: Sequence[Point2]) -> Polygon | None:
    """Valid polygon from a closed point list (largest part if self-intersecting), ``None`` if degenerate."""
    if len(points) < 4:
        return None
    polygon = Polygon(points)
    if not polygon.is_valid:
        polygon = polygon.buffer(0)
    if polygon.is_empty:
        return None
    if polygon.geom_type == 'MultiPolygon':
        return max(polygon.geoms, key=lambda p: p.area)
    return polygon if polygon.geom_type == 'Polygon' else None


def _snap(values: list[float]) -> list[float]:
    """Merge coordinates closer than 0.9 m into their mean."""
    groups: list[list[float]] = []
    for value in sorted(values):
        if not groups or value - groups[-1][-1] > 0.9:
            groups.append([value])
        else:
            groups[-1].append(value)
    return [sum(g) / len(g) for g in groups]


def split_into_rectangles(footprint: Polygon) -> list[tuple[int, int, int, int, int]] | None:
    """Decompose a right-angled footprint into at most five rectangles (prototype ``rects``).

    Returns rectangles ``(mx, mz, w, h, angle)`` with centre and size in decimetres and the direction of the long side
    in tenths of a degree (0 to 1799), or ``None`` if the footprint is not close enough to a union of rectangles.
    """
    coords = list(footprint.exterior.coords)
    longest = max(range(len(coords) - 1), key=lambda i: math.dist(coords[i], coords[i + 1]))
    angle = math.degrees(
        math.atan2(coords[longest + 1][1] - coords[longest][1], coords[longest + 1][0] - coords[longest][0])
    )
    origin = footprint.centroid
    rotated = affinity.rotate(footprint, -angle, origin=origin)
    corners = list(rotated.exterior.coords)[:-1]
    xs, ys = _snap([p[0] for p in corners]), _snap([p[1] for p in corners])
    if len(xs) < 2 or len(ys) < 2 or len(xs) > 9 or len(ys) > 9:
        return None
    inside = prepared.prep(rotated)
    cells = {
        (i, j)
        for i in range(len(xs) - 1)
        for j in range(len(ys) - 1)
        if inside.contains(Point((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2))
    }
    found: list[tuple[float, float, float, float]] = []
    rest = set(cells)
    while rest and len(found) < 5:
        best: tuple[float, set[tuple[int, int]], float, float, float, float] | None = None
        for i in range(len(xs) - 1):
            for k in range(i, len(xs) - 1):
                for j in range(len(ys) - 1):
                    for m in range(j, len(ys) - 1):
                        block = {(u, v) for u in range(i, k + 1) for v in range(j, m + 1)}
                        if not block <= cells:
                            continue
                        width, height = xs[k + 1] - xs[i], ys[m + 1] - ys[j]
                        new = sum((xs[u + 1] - xs[u]) * (ys[v + 1] - ys[v]) for u, v in sorted(block & rest))
                        score = new - (0 if min(width, height) > 3 else 20)
                        if new > 0 and (best is None or score > best[0] + 0.01):
                            best = (score, block, xs[i], ys[j], width, height)
        if best is None:
            break
        rest -= best[1]
        found.append(best[2:])
    union = unary_union([box(x, y, x + w, y + h) for x, y, w, h in found]) if found else None
    if union is None or union.is_empty or rotated.symmetric_difference(union).area > 0.13 * rotated.area:
        return None
    result: list[tuple[int, int, int, int, int]] = []
    for x, y, w, h in found:
        if w * h < 4:
            continue
        centre = affinity.rotate(Point(x + w / 2, y + h / 2), angle, origin=origin)
        direction = angle
        if h > w:
            w, h, direction = h, w, direction + 90
        result.append((quantize(centre.x), quantize(centre.y), quantize(w), quantize(h), round(direction % 180 * 10)))
    return result


def _osm_kind(tags: Tags, area: float) -> str:
    """Building kind of an OSM building: h house, g garage, i industrial, w apartments, k church, b station, o roof."""
    value = tags['building']
    if value in ('church', 'chapel'):
        return 'k'
    if value == 'train_station':
        return 'b'
    if value in ('garage', 'garages', 'shed', 'carport', 'hut'):
        return 'g'
    if value == 'roof':
        return 'o'
    if value in ('apartments', 'terrace'):
        return 'w'
    industrial = (
        'industrial',
        'warehouse',
        'retail',
        'commercial',
        'supermarket',
        'school',
        'sports_centre',
        'greenhouse',
        'digester',
    )
    if value in industrial or area > 650 or tags.get('amenity') == 'school':
        return 'i'
    return 'g' if area < 42 else 'h'


def _lod2_kind(building: Lod2Building, area: float) -> str:
    """Building kind of a LoD2 model; ``t`` is the water tower."""
    function = building.function
    if function == '51009_1610':
        return 'o'
    if function in ('31001_3041', '31001_3043') and area > 25:
        return 'k'
    if building.id.endswith(_WATER_TOWER_SUFFIX):
        return 't'
    if building.id.endswith(_STATION_SUFFIXES):
        return 'b'
    if function == '31001_2463' or (area < 55 and building.height < 5):
        return 'g'
    if function == '31001_1000' or (area < 420 and building.roof_type not in ('1000', '2100')):
        return 'h'
    return 'i'


def area_kind(tags: Tags) -> str | None:
    """Area kind for the tags of a closed way or multipolygon (prototype ``farbe``), ``None`` if not drawn."""
    landuse, natural, leisure = tags.get('landuse'), tags.get('natural'), tags.get('leisure')
    if leisure == 'swimming_pool':
        return 'pool'
    if natural == 'water':
        return 'water'
    if leisure == 'pitch':
        sport = tags.get('sport', '')
        if sport in ('tennis', 'beachvolleyball', 'boules', 'equestrian') or tags.get('surface') in (
            'clay',
            'sand',
            'tartan',
        ):
            return 'pitch_hard'
        if sport == 'soccer' or tags.get('surface') == 'grass':
            return 'pitch_grass'
        return 'pitch'
    if natural == 'wood' or landuse == 'forest':
        return 'forest'
    if natural == 'scrub':
        return 'scrub'
    if landuse == 'farmland':
        return 'farmland'
    if landuse == 'meadow' or natural == 'grassland':
        return 'meadow'
    green_landuse = ('grass', 'village_green', 'recreation_ground', 'flowerbed', 'allotments', 'orchard', 'cemetery')
    if landuse in green_landuse or leisure in ('park', 'garden', 'common'):
        return 'green'
    if leisure == 'playground':
        return 'sand'
    # Gewerbegebiete (industrial, commercial, retail) bleiben wie Wohngebiete ohne eigene Fläche: OpenStreetMap fasst damit
    # das ganze Gelände samt Rasen ein, grau sah alles nach Asphalt aus (Rückmeldung des Betreibers, 25.12.2026). Was dort
    # befestigt ist, kommt als Parkplatz, Weg oder Gebäude dazu.
    grey = (
        'railway',
        'garages',
        'brownfield',
        'construction',
        'quarry',
        'farmyard',
    )
    if landuse in grey:
        return 'developed'
    if tags.get('amenity') == 'parking':
        return 'parking'
    return None


def _way_kind(highway: str) -> str:
    if highway == 'secondary':
        return 'S'
    if highway == 'tertiary':
        return 'T'
    if HIGHWAY_WIDTH[highway] >= 5:
        return 'R'
    if highway == 'service':
        return 'V'
    if highway == 'track':
        return 'A'
    return 'F'


def _waterway_width(tags: Tags) -> float:
    named = {'Wertach': 24, 'Singold': 8.5, 'Gennach': 7}.get(tags.get('name', ''))
    if named:
        return named
    return {'river': 8, 'canal': 5, 'stream': 2.6}.get(tags['waterway'], 1.6)


class SceneBuilder:
    """Stateful port of ``baue.py``; call :meth:`build` once."""

    def __init__(
        self,
        osm: OsmData,
        lod2: list[Lod2Building],
        extent: Extent = EXTENT,
        seed: int = SEED,
        official: list[OfficialTree] | None = None,
    ) -> None:
        self.osm = osm
        self.lod2 = lod2
        self.official = official
        self.extent = extent
        self.field = box(extent.x0, extent.z0, extent.x1, extent.z1)
        self.random = random.Random(seed)
        self.ways_by_id: dict[str, Way] = {w.id: w for w in osm.ways}
        self.streets: dict[str, None] = {}
        self.scene = Scene()

    def points(self, way: Way) -> list[Point2]:
        return self.osm.way_points(way)

    def _street(self, name: str) -> None:
        self.streets.setdefault(name, None)

    # ---- buildings -------------------------------------------------------------------------------------------
    def _osm_buildings(self) -> tuple[list[Building], list[Polygon], list[tuple[Point, Tags]]]:
        osm = self.osm
        skip = {w.id for w in osm.ways if w.tags.get('building') == 'tower' or w.tags.get('man_made') == 'silo'}
        address_points = [
            (Point(osm.nodes[i]), t) for i, t in osm.node_tags.items() if 'addr:housenumber' in t and 'addr:street' in t
        ]
        raw: list[tuple[str, Tags, Polygon]] = []
        for way in osm.ways:
            if 'building' not in way.tags or way.id in skip:
                continue
            polygon = make_polygon(self.points(way))
            if polygon is None or polygon.area < 9 or not self.field.contains(polygon.centroid):
                continue
            raw.append((way.id, way.tags, polygon.simplify(0.25)))
        for relation in osm.relations:
            if 'building' not in relation.tags:
                continue
            for member in relation.members:
                if member.ref in self.ways_by_id and member.role == 'outer':
                    outer = make_polygon(self.points(self.ways_by_id[member.ref]))
                    if outer is not None and outer.area > 9:
                        raw.append((relation.id, relation.tags, outer.simplify(0.25)))
        tree = STRtree([g for _, _, g in raw])
        point_tags: dict[int, Tags] = {}
        for point, tags in address_points:
            for k in tree.query(point):
                if raw[int(k)][2].contains(point):
                    point_tags.setdefault(int(k), tags)
        buildings: list[Building] = []
        outlines: list[Polygon] = []
        for k, (osm_id, tags, polygon) in enumerate(raw):
            area = polygon.area
            levels_text = tags.get('building:levels', '')
            levels = float(levels_text) if re.fullmatch(r'[\d.]+', levels_text) else 0
            kind = _osm_kind(tags, area)
            flat = (
                tags.get('roof:shape') == 'flat'
                or kind == 'o'
                or (kind == 'i' and area > 420)
                or tags['building'] == 'garages'
            )
            if tags.get('height') and re.fullmatch(r'[\d.]+', tags['height']):
                height = float(tags['height']) - (3 if not flat else 0)
            elif levels:
                height = levels * 2.9 + 0.3
            else:
                height = {'g': 2.6, 'w': 9.2, 'i': 7 if area < 2500 else 9, 'k': 9, 'o': 4.5, 'b': 8}.get(kind) or (
                    4.2 if area < 80 else 5.7 + self.random.choice([0, 0.8])
                )
            address = tags if 'addr:street' in tags else point_tags.get(k, {})
            street = address.get('addr:street', '')
            number = address.get('addr:housenumber', '')
            if not (street and number):
                street, number = '', ''
            else:
                self._street(street)
            rects = None if flat else split_into_rectangles(polygon)
            centre = polygon.representative_point()
            building = Building(
                source='osm',
                kind=kind,
                height=quantize(height),
                cx=quantize(centre.x),
                cz=quantize(centre.y),
                street=street,
                number=number,
                address_source='osm' if street else '',
                osm_id=osm_id,
            )
            if rects:
                building.rects = rects
            else:
                building.ring = [(quantize(x), quantize(z)) for x, z in list(polygon.exterior.coords)[:-1]]
            buildings.append(building)
            outlines.append(polygon)
        return buildings, outlines, address_points

    def _lod2_buildings(
        self,
        osm_buildings: list[Building],
        osm_outlines: list[Polygon],
        address_points: list[tuple[Point, Tags]],
    ) -> tuple[list[Building], list[Polygon]]:
        # Brückenbauwerke (ALKIS 53001_1800) über Unterführungen zeichnet der Browser als Bahnbrücke (webgl/Bridges.ts);
        # als Haus gezeichnet lag dort ein Block quer über den Gleisen (Taubentalstraße)
        crossings = [Point(u.crossing[0] / 10, u.crossing[1] / 10) for u in self.scene.underpasses]
        candidates = [b for b in self.lod2 if self.field.contains(b.footprint.centroid) and b.footprint.area > 6 and b.height > 1]
        models = [b for b in candidates if not (b.function == BRIDGE_FUNCTION and any(b.footprint.distance(c) < 15 for c in crossings))]
        self.scene.stats['lod2_bridges_skipped'] = len(candidates) - len(models)
        self.scene.stats['lod2_in_extent'] = len(models)
        tree = STRtree([b.footprint for b in models])
        osm_address: dict[int, tuple[str, str]] = {}
        remaining: list[int] = []
        for k, outline in enumerate(osm_outlines):
            overlaps = [
                (models[int(i)].footprint.intersection(outline).area, int(i))
                for i in tree.query(outline, predicate='intersects')
            ]
            if sum(a for a, _ in overlaps) > 0.25 * outline.area:
                source = osm_buildings[k]
                if source.street:
                    for overlap, i in overlaps:
                        if overlap > 0.5 * models[i].footprint.area or overlap > 0.5 * outline.area:
                            osm_address.setdefault(i, (source.street, source.number))
            else:
                remaining.append(k)
        for point, tags in address_points:
            for i in tree.query(point, predicate='intersects'):
                self._street(tags['addr:street'])
                osm_address.setdefault(int(i), (tags['addr:street'], tags['addr:housenumber']))
        result: list[Building] = []
        official = 0
        for index, model in enumerate(models):
            street, number, address_source = '', '', ''
            if index in osm_address:
                (street, number), address_source = osm_address[index], 'osm'
            if model.number:
                street, number, address_source = model.street, model.number, 'lod2'
                self._street(street)
                official += 1
            area = model.footprint.area
            kind = _lod2_kind(model, area)
            centre = model.footprint.representative_point()
            cx, cz = quantize(centre.x), quantize(centre.y)
            vertices: list[tuple[int, int, int]] = []
            index_of: dict[tuple[int, int, int], int] = {}
            faces: list[tuple[bool, list[int]]] = []
            for surface in model.surfaces:
                if surface.kind == 'G':
                    continue
                face: list[int] = []
                for x, z, y in surface.points:
                    vertex = (quantize(x) - cx, quantize(z) - cz, max(0, quantize(y)))
                    if vertex not in index_of:
                        index_of[vertex] = len(index_of)
                        vertices.append(vertex)
                    if not face or face[-1] != index_of[vertex]:
                        face.append(index_of[vertex])
                if len(face) > 1 and face[0] == face[-1]:
                    face.pop()
                if len(set(face)) > 2:
                    faces.append((surface.kind == 'R', face))
            if kind == 'g' and (model.function == '31001_2463' or area < 30):
                street, number, address_source = '', '', ''
            result.append(
                Building(
                    source='lod2',
                    kind=kind,
                    height=quantize(model.height),
                    cx=cx,
                    cz=cz,
                    street=street,
                    number=number,
                    address_source=address_source,
                    vertices=vertices,
                    faces=faces,
                    lod2_id=model.id,
                )
            )
        self.scene.stats['lod2_official_addresses'] = official
        kept = [osm_buildings[k] for k in remaining]
        self.scene.stats['osm_only_buildings'] = len(kept)
        self.scene.stats['lod2_with_address'] = sum(1 for b in result if b.street)
        footprints = [osm_outlines[k] for k in remaining] + [m.footprint for m in models]
        return kept + result, footprints

    # ---- areas -----------------------------------------------------------------------------------------------
    def _add_area(self, geometry: BaseGeometry, kind: str) -> None:
        clipped = geometry.intersection(self.field)
        for part in getattr(clipped, 'geoms', [clipped]):
            if part.geom_type != 'Polygon' or part.area < 12:
                continue
            simple = part.simplify(0.6)
            if simple.geom_type == 'Polygon' and not simple.is_empty:
                self.scene.areas.append(Area(kind, simple))

    def _relation_ring(self, relation: Relation, role: str) -> BaseGeometry | None:
        lines = [
            LineString(self.points(self.ways_by_id[m.ref]))
            for m in relation.members
            if m.ref in self.ways_by_id
            and (m.role or 'outer') == role
            and len(self.points(self.ways_by_id[m.ref])) > 1
        ]
        if not lines:
            return None
        merged = linemerge(lines)
        rings = [Polygon(line) for line in getattr(merged, 'geoms', [merged]) if line.is_ring]
        return unary_union([r.buffer(0) for r in rings]) if rings else None

    def _areas(self) -> None:
        for way in self.osm.ways:
            tags = way.tags
            if (
                'building' in tags
                or tags.get('tunnel')
                or tags.get('parking') == 'underground'
                or not way.refs
                or way.refs[0] != way.refs[-1]
            ):
                continue
            kind = area_kind(tags)
            if kind:
                polygon = make_polygon(self.points(way))
                if polygon is not None:
                    self._add_area(polygon, kind)
        for relation in self.osm.relations:
            if relation.tags.get('type') != 'multipolygon':
                continue
            kind = area_kind(relation.tags)
            if not kind:
                continue
            outer = self._relation_ring(relation, 'outer')
            if outer is None or outer.is_empty:
                label = relation.tags.get('landuse') or relation.tags.get('natural')
                self.scene.warnings.append(f'open multipolygon {relation.id} ({label}, {relation.tags.get("name")})')
                continue
            inner = self._relation_ring(relation, 'inner')
            self._add_area(outer.difference(inner) if inner is not None else outer, kind)
        self.scene.areas.sort(key=lambda a: (AREA_KINDS.index(a.kind), -a.polygon.area))

    # ---- ways ------------------------------------------------------------------------------------------------
    def _clip(self, points: list[Point2], tolerance: float) -> list[list[Point2]]:
        clipped = LineString(points).intersection(self.field)
        if tolerance:
            clipped = clipped.simplify(tolerance)
        return [
            [(float(x), float(z)) for x, z in part.coords]
            for part in getattr(clipped, 'geoms', [clipped])
            if part.geom_type == 'LineString' and len(part.coords) > 1
        ]

    def _ways(self) -> None:
        # Straßen mit tunnel=yes unter der Bahn sind offene Unterführungen: Der Browser senkt dort den Boden
        open_tunnels = {underpass.way for underpass in self.scene.underpasses}
        self.scene.stats['underpasses'] = len(self.scene.underpasses)
        for way in self.osm.ways:
            tags = way.tags
            highway = tags.get('highway')
            points = self.points(way)
            if (
                len(points) < 2
                or (tags.get('tunnel') in ('yes', 'building_passage') and way.id not in open_tunnels)
                or tags.get('area') == 'yes'
                or tags.get('indoor')
                or tags.get('level') == '-1'
            ):
                continue
            if highway in HIGHWAY_WIDTH:
                kind = _way_kind(highway)
                if highway == 'path' and tags.get('informal') == 'yes':
                    continue
                for part in self._clip(points, 0 if kind in 'ST' else 0.5):
                    self.scene.ways.append(WayLine(kind, 0, part))
            elif tags.get('railway') == 'rail':
                for part in self._clip(points, 0.3):
                    self.scene.ways.append(WayLine('G', 0, part))
            elif tags.get('waterway') in ('river', 'stream', 'canal', 'ditch', 'fish_pass'):
                width = quantize(_waterway_width(tags))
                for part in self._clip(points, 0.6):
                    self.scene.ways.append(WayLine('W', width, part))
        for way in self.osm.ways:
            if way.tags.get('railway') == 'platform':
                polygon = make_polygon(self.points(way))
                if polygon is not None and polygon.area > 30:
                    self.scene.platforms.append(polygon)

    # ---- train paths -----------------------------------------------------------------------------------------
    def _trains(self) -> None:
        nodes = self.osm.nodes
        graph: dict[str, list[tuple[str, float]]] = defaultdict(list)
        for way in self.osm.ways:
            if way.tags.get('railway') == 'rail' and way.tags.get('service') is None:
                for a, b in zip(way.refs, way.refs[1:], strict=False):
                    if a in nodes and b in nodes:
                        length = math.dist(nodes[a], nodes[b])
                        graph[a].append((b, length))
                        graph[b].append((a, length))
        if not graph:
            self.scene.warnings.append('no rail graph, no train paths')
            return

        def shortest(start: str, goal: str) -> list[str]:
            distance = {start: 0.0}
            previous: dict[str, str] = {}
            queue: list[tuple[float, str]] = [(0.0, start)]
            while queue:
                cost, node = heapq.heappop(queue)
                if node == goal:
                    break
                for neighbour, length in graph[node]:
                    if cost + length < distance.get(neighbour, 1e9):
                        distance[neighbour] = cost + length
                        previous[neighbour] = node
                        heapq.heappush(queue, (cost + length, neighbour))
            if goal not in distance:
                return [start]
            path = [goal]
            while path[-1] != start:
                path.append(previous[path[-1]])
            return path[::-1]

        def nearest(point: Point2) -> str:
            return min(graph, key=lambda n: math.dist(nodes[n], point))

        for waypoints in TRAIN_WAYPOINTS:
            path: list[str] = []
            for a, b in zip(waypoints, waypoints[1:], strict=False):
                path += shortest(nearest(a), nearest(b))
            points = [nodes[path[0]]]
            for node in path[1:]:
                if nodes[node] != points[-1]:
                    points.append(nodes[node])
            self.scene.trains.append([(quantize(x), quantize(z)) for x, z in points])

    # ---- trees -----------------------------------------------------------------------------------------------
    def _official_trees(self, buildings: list[Building], footprints: list[Polygon]) -> list[OfficialTree]:
        """Official trees in the extent that do not stand inside a building, with the crown narrowed next to houses.

        Fills ``scene.official_trees`` and returns the trees kept (for the rules of the drawn and OSM trees).
        """
        assert self.official is not None and len(buildings) == len(footprints)
        stats = self.scene.stats
        index = STRtree(footprints)
        kept: list[OfficialTree] = []
        seen: dict[tuple[int, int], int] = {}
        narrowed = inside = outside = duplicates = 0
        for tree in sorted(self.official, key=lambda t: t.fid):
            point = Point(tree.x, tree.z)
            if not self.field.contains(point):
                outside += 1
                continue
            if len(index.query(point, predicate='intersects')) > 0:
                inside += 1
                continue
            x, z = quantize(tree.x), quantize(tree.z)
            if (x, z) in seen:
                # Same decimetre twice (not in the lot of 27.12.2026): one tree, the higher one counts
                duplicates += 1
                k = seen[(x, z)]
                if tree.height > kept[k].height:
                    kept[k] = tree
                continue
            seen[(x, z)] = len(kept)
            kept.append(tree)
        for tree in kept:
            point = Point(tree.x, tree.z)
            crown = crown_radius(tree.height)
            bottom = CROWN_BOTTOM_SHARE * tree.height
            near = [
                point.distance(footprints[int(k)])
                for k in index.query(point.buffer(crown), predicate='intersects')
                if buildings[int(k)].height / 10 > bottom
            ]
            if near and min(near) < crown:
                crown = max(CROWN_NARROWEST, min(near))
                narrowed += 1
            self.scene.official_trees.append((quantize(tree.x), quantize(tree.z), quantize(tree.height), quantize(crown)))
        stats['trees_official'] = len(self.scene.official_trees)
        stats['trees_official_outside'] = outside
        stats['trees_official_in_building'] = inside
        stats['trees_official_duplicates'] = duplicates
        stats['trees_official_narrowed'] = narrowed
        return kept

    def _trees(self, buildings: list[Building], footprints: list[Polygon]) -> None:
        osm, rng, trees = self.osm, self.random, self.scene.trees
        official = None if self.official is None else STRtree([Point(t.x, t.z) for t in self._official_trees(buildings, footprints)])
        blocked: list[BaseGeometry] = list(footprints)
        for way in osm.ways:
            highway = way.tags.get('highway')
            if highway in HIGHWAY_WIDTH and highway != 'path' and len(self.points(way)) > 1:
                blocked.append(LineString(self.points(way)).buffer(HIGHWAY_WIDTH[highway] / 2 + 1.2))
        for way in osm.ways:
            if way.tags.get('railway') == 'rail' and len(self.points(way)) > 1:
                blocked.append(LineString(self.points(way)).buffer(5))
        for way in osm.ways:
            if way.tags.get('waterway') and len(self.points(way)) > 1:
                blocked.append(LineString(self.points(way)).buffer(6 if way.tags['waterway'] == 'river' else 2))
        blocked += [a.polygon for a in self.scene.areas if a.kind in ('water', 'pitch_grass', 'pitch_hard', 'pitch', 'pool')]
        occupied = STRtree(blocked)

        def free(x: float, z: float, radius: float) -> bool:
            return self.field.contains(Point(x, z)) and len(
                occupied.query(Point(x, z).buffer(radius), predicate='intersects')
            ) == 0

        def scatter(area: BaseGeometry, spacing: float, low: float, high: float, radius: float = 1) -> None:
            x0, z0, x1, z1 = area.bounds
            inside = prepared.prep(area)
            for _ in range(int((x1 - x0) * (z1 - z0) / spacing)):
                x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
                if inside.contains(Point(x, z)) and free(x, z, radius):
                    trees.append((quantize(x), quantize(z), quantize(rng.uniform(low, high))))

        skipped = 0
        for a in self.scene.areas:
            if a.kind in ('forest', 'scrub') and official is not None and len(official.query(a.polygon, predicate='contains')) > 0:
                skipped += 1  # the office has measured trees here: nothing drawn
                continue
            if a.kind == 'forest':
                scatter(a.polygon, 75, 3, 5.4)
            elif a.kind == 'scrub':
                scatter(a.polygon, 60, 1.8, 3.8)
        self.scene.stats['trees_woodland'] = len(trees)
        if official is not None:
            self.scene.stats['woodland_areas_with_official'] = skipped
            self._osm_trees(official)
            self.scene.stats['trees'] = len(trees)
            return
        gardens = unary_union([g.buffer(28) for g in footprints if g.area > 60]).buffer(-6)
        for part in getattr(gardens, 'geoms', [gardens]):
            scatter(part, 230, 1.3, 3.3, 2.4)
        for a in self.scene.areas:
            if a.kind == 'green':
                scatter(a.polygon, 420, 2, 3.6, 2)
        for way in osm.ways:
            if way.tags.get('natural') == 'tree_row' and len(self.points(way)) > 1:
                line = LineString(self.points(way))
                for s in range(0, int(line.length), 8):
                    p = line.interpolate(s)
                    trees.append((quantize(p.x), quantize(p.y), 28))
            name = way.tags.get('name')
            if name in ('Singold', 'Gennach', 'Wertach') and way.tags.get('waterway'):
                line = LineString(self.points(way))
                for s in range(0, int(line.length), 11):
                    p = line.interpolate(s)
                    offset = rng.choice([1, -1]) * (rng.uniform(8, 15) + (12 if name == 'Wertach' else 0))
                    q = line.interpolate(s + 1)
                    u, v = q.x - p.x, q.y - p.y
                    x, z = p.x - v * offset, p.y + u * offset
                    if rng.random() < 0.8 and free(x, z, 2):
                        trees.append((quantize(x), quantize(z), quantize(rng.uniform(2.6, 5))))
        for node_id, tags in osm.node_tags.items():
            if tags.get('natural') == 'tree' and self.field.contains(Point(osm.nodes[node_id])):
                x, z = osm.nodes[node_id]
                trees.append((quantize(x), quantize(z), 32))
        self.scene.stats['trees'] = len(trees)

    def _osm_trees(self, official: STRtree) -> None:
        """Single trees from OSM without an official tree within :data:`OSM_TREE_RADIUS`."""
        kept = replaced = 0
        for node_id, tags in self.osm.node_tags.items():
            if tags.get('natural') == 'tree' and self.field.contains(Point(self.osm.nodes[node_id])):
                x, z = self.osm.nodes[node_id]
                if len(official.query(Point(x, z), predicate='dwithin', distance=OSM_TREE_RADIUS)) > 0:
                    replaced += 1
                    continue
                self.scene.trees.append((quantize(x), quantize(z), 32))
                kept += 1
        self.scene.stats['trees_osm_kept'] = kept
        self.scene.stats['trees_osm_replaced'] = replaced

    # ---- silos and chimneys ----------------------------------------------------------------------------------
    def _structures(self) -> None:
        for way in self.osm.ways:
            man_made = way.tags.get('man_made')
            if man_made not in ('silo', 'chimney'):
                continue
            polygon = make_polygon(self.points(way))
            if polygon is None:
                continue
            c = polygon.centroid
            if not self.field.contains(c):
                self.scene.warnings.append(f'{man_made} {way.id} outside the extent, skipped')
                continue
            if man_made == 'silo':
                self.scene.silos.append((quantize(c.x), quantize(c.y), quantize(math.sqrt(polygon.area / math.pi))))
            else:
                self.scene.chimneys.append((quantize(c.x), quantize(c.y)))

    def build(self) -> Scene:
        """Run all steps in the prototype's order (the order of random numbers matters)."""
        self.scene.underpasses = find_underpasses(self.osm)
        osm_buildings, outlines, address_points = self._osm_buildings()
        buildings, footprints = self._lod2_buildings(osm_buildings, outlines, address_points)
        self.scene.buildings = buildings
        self._areas()
        self._ways()
        self._trains()
        self._trees(buildings, footprints)
        self._structures()
        stats = self.scene.stats
        stats['lod2_all'] = len(self.lod2)
        stats['street_names'] = len(self.streets)
        stats['charging_stations'] = len(self.osm.charging_stations())
        return self.scene


def build_scene(
    osm: OsmData, lod2: list[Lod2Building], extent: Extent = EXTENT, seed: int = SEED, official: list[OfficialTree] | None = None
) -> Scene:
    """Build the scene from parsed inputs; deterministic for equal inputs and seed. ``official``: single trees of the
    survey office (``trees.py``); without them the trees are drawn as in the prototype."""
    return SceneBuilder(osm, lod2, extent, seed, official).build()


def kind_counts(buildings: list[Building]) -> Counter[str]:
    """Number of buildings per ``source:kind`` (for the build log)."""
    return Counter(f'{b.source}:{b.kind}' for b in buildings)
