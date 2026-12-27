"""Split the scene into 400 m tiles and encode them (format in ``FORMAT.md``).

LoD2 buildings (CC BY 4.0), official single trees (CC BY 4.0) and everything derived from OpenStreetMap (ODbL) are
written to separate files. Buildings, trees, silos and chimneys belong to the tile of their anchor point; areas, platforms and lines are clipped at the tile
edges, so that a tile can be dropped without leaving geometry of its neighbours behind.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field

from shapely.geometry import LineString, Polygon, box
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree

from .binary import Reader, Writer, header, iter_sections, read_header, section
from .geo import STEPS_PER_METRE, TILE_SIZE, Extent, quantize, tile_of, tile_range
from .scene import AREA_KINDS, Building, Scene, WayLine
from .underpass import Underpass

Tile = tuple[int, int]

#: Section type codes.
SECTION_LOD2_BUILDINGS = 1
SECTION_OSM_BUILDINGS = 2
SECTION_AREAS = 3
SECTION_WAYS = 4
SECTION_PLATFORMS = 5
SECTION_TREES = 6
SECTION_SILOS = 7
SECTION_CHIMNEYS = 8
SECTION_TRAINS = 9
#: Roads under railway bridges in ``trains.bin`` (scripts/city/underpass.py)
SECTION_UNDERPASSES = 14
#: Official single trees of the survey office in ``trees/x{i}z{j}.bin`` (scripts/city/trees.py)
SECTION_OFFICIAL_TREES = 15

#: Building kind codes: house, garage, industrial/large, apartments, church, station, roof only, water tower.
BUILDING_KINDS: dict[str, int] = {'h': 1, 'g': 2, 'i': 3, 'w': 4, 'k': 5, 'b': 6, 'o': 7, 't': 8}

#: Line kind codes: secondary, tertiary, residential, service, track, foot/cycle path, rail, waterway.
WAY_KINDS: dict[str, int] = {'S': 1, 'T': 2, 'R': 3, 'V': 4, 'A': 5, 'F': 6, 'G': 7, 'W': 8}

TILE_DM = TILE_SIZE * STEPS_PER_METRE


def tile_name(tile: Tile) -> str:
    """File stem of a tile, e.g. ``x-1z0`` for ``(-1, 0)``."""
    return f'x{tile[0]}z{tile[1]}'


def tile_box(tile: Tile) -> Polygon:
    """Tile rectangle in metres."""
    i, j = tile
    return box(i * TILE_SIZE, j * TILE_SIZE, (i + 1) * TILE_SIZE, (j + 1) * TILE_SIZE)


def _dedupe(points: list[tuple[int, int]], closed: bool) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for p in points:
        if not out or out[-1] != p:
            out.append(p)
    if closed and len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


def _rings(polygon: Polygon) -> list[list[tuple[int, int]]]:
    """Quantized rings of a polygon (exterior counter-clockwise in x/z, holes clockwise), degenerate rings dropped."""
    polygon = orient(polygon, 1.0)
    rings = []
    for ring in [polygon.exterior, *polygon.interiors]:
        points = _dedupe([(quantize(x), quantize(z)) for x, z in list(ring.coords)[:-1]], closed=True)
        if len(set(points)) >= 3:
            rings.append(points)
        elif not rings:
            return []
    return rings


def _polygon_parts(geometry: BaseGeometry) -> list[Polygon]:
    if geometry.is_empty:
        return []
    if geometry.geom_type == 'Polygon':
        return [geometry]
    return [g for part in getattr(geometry, 'geoms', []) for g in _polygon_parts(part)]


def _line_parts(geometry: BaseGeometry) -> list[list[tuple[float, float]]]:
    if geometry.is_empty:
        return []
    if geometry.geom_type in ('LineString', 'LinearRing'):
        return [list(geometry.coords)]
    return [p for part in getattr(geometry, 'geoms', []) for p in _line_parts(part)]


@dataclass
class TileContent:
    """Everything that ends up in the two files of one tile; coordinates in absolute decimetres."""

    lod2: list[Building] = field(default_factory=list)
    osm: list[Building] = field(default_factory=list)
    areas: list[tuple[int, list[list[tuple[int, int]]]]] = field(default_factory=list)
    ways: list[tuple[int, int, list[tuple[int, int]]]] = field(default_factory=list)
    platforms: list[list[tuple[int, int]]] = field(default_factory=list)
    trees: list[tuple[int, int, int]] = field(default_factory=list)
    silos: list[tuple[int, int, int]] = field(default_factory=list)
    chimneys: list[tuple[int, int]] = field(default_factory=list)
    #: Official single trees ``(x, z, height, crown radius)``, own file and licence
    official: list[tuple[int, int, int, int]] = field(default_factory=list)

    def has_osm(self) -> bool:
        return bool(self.osm or self.areas or self.ways or self.platforms or self.trees or self.silos or self.chimneys)


def split_scene(scene: Scene, extent: Extent) -> dict[Tile, TileContent]:
    """Distribute the scene over the tile grid of ``extent``; tiles are created only where there is content."""
    columns, rows = tile_range(extent)
    grid = [(i, j) for j in rows for i in columns]
    tiles: dict[Tile, TileContent] = {}

    def content(tile: Tile) -> TileContent:
        if tile not in tiles:
            tiles[tile] = TileContent()
        return tiles[tile]

    for building in scene.buildings:
        target = content(tile_of(building.cx, building.cz))
        (target.lod2 if building.source == 'lod2' else target.osm).append(building)
    for tree in scene.trees:
        content(tile_of(tree[0], tree[1])).trees.append(tree)
    for tree in scene.official_trees:
        content(tile_of(tree[0], tree[1])).official.append(tree)
    for silo in scene.silos:
        content(tile_of(silo[0], silo[1])).silos.append(silo)
    for chimney in scene.chimneys:
        content(tile_of(chimney[0], chimney[1])).chimneys.append(chimney)

    area_index = STRtree([a.polygon for a in scene.areas]) if scene.areas else None
    platform_index = STRtree(scene.platforms) if scene.platforms else None
    way_lines = scene.ways
    way_geoms = [LineString(w.points) for w in way_lines]
    way_index = STRtree(way_geoms) if way_geoms else None
    for tile in grid:
        cell = tile_box(tile)
        if area_index is not None:
            for k in sorted(int(k) for k in area_index.query(cell, predicate='intersects')):
                area = scene.areas[k]
                for part in _polygon_parts(area.polygon.intersection(cell)):
                    rings = _rings(part)
                    if rings:
                        content(tile).areas.append((AREA_KINDS.index(area.kind), rings))
        if platform_index is not None:
            for k in sorted(int(k) for k in platform_index.query(cell, predicate='intersects')):
                for part in _polygon_parts(scene.platforms[k].intersection(cell)):
                    rings = _rings(part)
                    if rings:
                        content(tile).platforms.append(rings[0])
        if way_index is not None:
            for k in sorted(int(k) for k in way_index.query(cell, predicate='intersects')):
                way = way_lines[k]
                for line in _line_parts(way_geoms[k].intersection(cell)):
                    points = _dedupe([(quantize(x), quantize(z)) for x, z in line], closed=False)
                    if len(points) > 1:
                        content(tile).ways.append((WAY_KINDS[way.kind], way.width, points))
    return dict(sorted(tiles.items()))


def _origin(tile: Tile) -> tuple[int, int]:
    return (tile[0] * TILE_DM, tile[1] * TILE_DM)


def encode_lod2(tile: Tile, buildings: list[Building]) -> bytes:
    """Encode the LoD2 file of a tile."""
    ox, oz = _origin(tile)
    out = Writer()
    for b in buildings:
        out.u8(BUILDING_KINDS[b.kind])
        out.uvar(b.height)
        out.svar(b.cx - ox)
        out.svar(b.cz - oz)
        out.uvar(len(b.vertices))
        last = (0, 0, 0)
        for vertex in b.vertices:
            out.svar(vertex[0] - last[0])
            out.svar(vertex[1] - last[1])
            out.svar(vertex[2] - last[2])
            last = vertex
        out.uvar(len(b.faces))
        previous = 0
        for is_roof, indices in b.faces:
            out.uvar(len(indices) * 2 + (1 if is_roof else 0))
            for index in indices:
                out.svar(index - previous)
                previous = index
    return header('lod2', tile) + section(SECTION_LOD2_BUILDINGS, len(buildings), out.bytes())


def encode_osm(tile: Tile, c: TileContent) -> bytes:
    """Encode the OSM file of a tile; empty sections are left out."""
    origin = _origin(tile)
    ox, oz = origin
    parts = [header('osm', tile)]
    if c.osm:
        out = Writer()
        for b in c.osm:
            out.u8(BUILDING_KINDS[b.kind])
            out.uvar(b.height)
            out.svar(b.cx - ox)
            out.svar(b.cz - oz)
            out.uvar(len(b.rects))
            for mx, mz, w, h, angle in b.rects:
                out.svar(mx - b.cx)
                out.svar(mz - b.cz)
                out.uvar(w)
                out.uvar(h)
                out.uvar(angle)
            if not b.rects:
                out.polyline(b.ring, (b.cx, b.cz))
        parts.append(section(SECTION_OSM_BUILDINGS, len(c.osm), out.bytes()))
    if c.areas:
        out = Writer()
        for kind, rings in c.areas:
            out.u8(kind)
            out.uvar(len(rings))
            for ring in rings:
                out.polyline(ring, origin)
        parts.append(section(SECTION_AREAS, len(c.areas), out.bytes()))
    if c.ways:
        out = Writer()
        for kind, width, points in c.ways:
            out.u8(kind)
            out.uvar(width)
            out.polyline(points, origin)
        parts.append(section(SECTION_WAYS, len(c.ways), out.bytes()))
    if c.platforms:
        out = Writer()
        for ring in c.platforms:
            out.polyline(ring, origin)
        parts.append(section(SECTION_PLATFORMS, len(c.platforms), out.bytes()))
    if c.trees:
        out = Writer()
        last = origin
        for x, z, size in sorted(c.trees, key=lambda t: (t[1], t[0], t[2])):
            out.svar(x - last[0])
            out.svar(z - last[1])
            out.uvar(size)
            last = (x, z)
        parts.append(section(SECTION_TREES, len(c.trees), out.bytes()))
    if c.silos:
        out = Writer()
        for x, z, radius in c.silos:
            out.svar(x - ox)
            out.svar(z - oz)
            out.uvar(radius)
        parts.append(section(SECTION_SILOS, len(c.silos), out.bytes()))
    if c.chimneys:
        out = Writer()
        for x, z in c.chimneys:
            out.svar(x - ox)
            out.svar(z - oz)
        parts.append(section(SECTION_CHIMNEYS, len(c.chimneys), out.bytes()))
    return b''.join(parts)


def encode_trees(tile: Tile, trees: list[tuple[int, int, int, int]]) -> bytes:
    """Official single trees of one tile: sorted by ``z``, then ``x``, the first relative to the tile origin, every
    further one relative to the tree before; height and crown radius in decimetres."""
    out = Writer()
    last = _origin(tile)
    for x, z, height, crown in sorted(trees, key=lambda t: (t[1], t[0], t[2], t[3])):
        out.svar(x - last[0])
        out.svar(z - last[1])
        out.uvar(height)
        out.uvar(crown)
        last = (x, z)
    return header('trees', tile) + section(SECTION_OFFICIAL_TREES, len(trees), out.bytes())


def encode_trains(trains: list[list[tuple[int, int]]], underpasses: Sequence[Underpass] = ()) -> bytes:
    """Encode the train paths (global OSM file with tile index ``(0, 0)``, i.e. relative to the origin), then the roads
    under railway bridges: clearance, crossing point and the road on both sides (``FORMAT.md``)."""
    out = Writer()
    for path in trains:
        out.polyline(path)
    data = header('osm', (0, 0)) + section(SECTION_TRAINS, len(trains), out.bytes())
    if underpasses:
        below = Writer()
        for underpass in underpasses:
            below.uvar(underpass.clearance)
            below.svar(underpass.crossing[0])
            below.svar(underpass.crossing[1])
            below.polyline(underpass.line, underpass.crossing)
        data += section(SECTION_UNDERPASSES, len(underpasses), below.bytes())
    return data


def encode_water(ways: list[WayLine]) -> bytes:
    """Encode the waterways of the whole town unclipped and in flow direction (global OSM file, tile ``(0, 0)``).

    The engine needs every river and stream as one line to keep its water from flowing uphill; the tiles only hold
    pieces. OpenStreetMap draws waterways in flow direction, the order of the points is kept.
    """
    out = Writer()
    lines = []
    for way in ways:
        points = _dedupe([(quantize(x), quantize(z)) for x, z in way.points], closed=False)
        if way.kind == 'W' and len(points) > 1:
            lines.append((way.width, points))
    for width, points in lines:
        out.u8(WAY_KINDS['W'])
        out.uvar(width)
        out.polyline(points)
    return header('osm', (0, 0)) + (section(SECTION_WAYS, len(lines), out.bytes()) if lines else b'')


# ---- decoding (reference implementation, used by the tests) ------------------------------------------------------
_KIND_NAMES = {code: name for name, code in BUILDING_KINDS.items()}
_WAY_NAMES = {code: name for name, code in WAY_KINDS.items()}


def _decode_lod2(r: Reader, count: int, ox: int, oz: int) -> list[dict[str, object]]:
    result = []
    for _ in range(count):
        kind = _KIND_NAMES[r.u8()]
        height = r.uvar()
        cx, cz = ox + r.svar(), oz + r.svar()
        vertices = []
        last = (0, 0, 0)
        for _ in range(r.uvar()):
            last = (last[0] + r.svar(), last[1] + r.svar(), last[2] + r.svar())
            vertices.append(last)
        faces = []
        previous = 0
        for _ in range(r.uvar()):
            head = r.uvar()
            indices = []
            for _ in range(head >> 1):
                previous += r.svar()
                indices.append(previous)
            faces.append((bool(head & 1), indices))
        result.append({'kind': kind, 'height': height, 'cx': cx, 'cz': cz, 'vertices': vertices, 'faces': faces})
    return result


def _decode_osm_buildings(r: Reader, count: int, ox: int, oz: int) -> list[dict[str, object]]:
    result = []
    for _ in range(count):
        kind = _KIND_NAMES[r.u8()]
        height = r.uvar()
        cx, cz = ox + r.svar(), oz + r.svar()
        rects = []
        for _ in range(r.uvar()):
            mx, mz = cx + r.svar(), cz + r.svar()
            rects.append((mx, mz, r.uvar(), r.uvar(), r.uvar()))
        ring = [] if rects else r.polyline((cx, cz))
        result.append({'kind': kind, 'height': height, 'cx': cx, 'cz': cz, 'rects': rects, 'ring': ring})
    return result


def decode_tile(data: bytes) -> dict[str, object]:
    """Decode a tile file into plain Python structures with absolute decimetre coordinates."""
    set_name, tile = read_header(data)
    origin = _origin(tile)
    ox, oz = origin
    out: dict[str, object] = {'set': set_name, 'tile': tile}
    for kind, count, r in iter_sections(data):
        if kind == SECTION_LOD2_BUILDINGS:
            out['buildings'] = _decode_lod2(r, count, ox, oz)
        elif kind == SECTION_OSM_BUILDINGS:
            out['buildings'] = _decode_osm_buildings(r, count, ox, oz)
        elif kind == SECTION_AREAS:
            areas = []
            for _ in range(count):
                area_kind = AREA_KINDS[r.u8()]
                areas.append((area_kind, [r.polyline(origin) for _ in range(r.uvar())]))
            out['areas'] = areas
        elif kind == SECTION_WAYS:
            out['ways'] = [(_WAY_NAMES[r.u8()], r.uvar(), r.polyline(origin)) for _ in range(count)]
        elif kind == SECTION_PLATFORMS:
            out['platforms'] = [r.polyline(origin) for _ in range(count)]
        elif kind == SECTION_TREES:
            trees = []
            x, z = origin
            for _ in range(count):
                x += r.svar()
                z += r.svar()
                trees.append((x, z, r.uvar()))
            out['trees'] = trees
        elif kind == SECTION_OFFICIAL_TREES:
            official = []
            x, z = origin
            for _ in range(count):
                x += r.svar()
                z += r.svar()
                official.append((x, z, r.uvar(), r.uvar()))
            out['official'] = official
        elif kind == SECTION_SILOS:
            out['silos'] = [(ox + r.svar(), oz + r.svar(), r.uvar()) for _ in range(count)]
        elif kind == SECTION_CHIMNEYS:
            out['chimneys'] = [(ox + r.svar(), oz + r.svar()) for _ in range(count)]
        elif kind == SECTION_TRAINS:
            out['trains'] = [r.polyline(origin) for _ in range(count)]
        elif kind == SECTION_UNDERPASSES:
            underpasses = []
            for _ in range(count):
                clearance = r.uvar()
                crossing = (ox + r.svar(), oz + r.svar())
                underpasses.append({'clearance': clearance, 'crossing': crossing, 'line': r.polyline(crossing)})
            out['underpasses'] = underpasses
        else:
            raise ValueError(f'unknown section type {kind}')
        if not r.at_end():
            raise ValueError(f'section {kind} has trailing bytes')
    return out
