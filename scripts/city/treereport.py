"""Check report of the official single trees (``var/trees-report.md``), written by ``build.py --trees-report``.

It answers what was looked at before the trees replaced the drawn ones: how many stand in the extent, how high they
are, how many fall into forests, buildings, water, rails and roads, how far the single trees of OpenStreetMap are from
the nearest official one, which tile is the largest, and whether the two heights of the file mean what we assume
(``dgmhoehe`` against our DGM1). The rules that follow from it are applied in ``scene.py``.
"""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree

from .dgm import DgmTile
from .geo import EXTENT, METRES_PER_DEG_LAT, METRES_PER_DEG_LON, ORIGIN_LAT, ORIGIN_LON, Extent, quantize, tile_of
from .osm import OsmData
from .scene import HIGHWAY_WIDTH, OSM_TREE_RADIUS, Scene, _waterway_width
from .trees import CROWN_MAX, CROWN_MIN, OfficialTree, crown_radius

_TO_UTM = Transformer.from_crs(4326, 25832, always_xy=True)
#: Every n-th tree of the extent is compared with DGM1 (deterministic sample).
SAMPLE_EVERY = 25
#: Half width of a track in metres (standard gauge plus sleepers), for "on the rails".
RAIL_HALF_WIDTH = 1.5
HEIGHT_BINS = (5.5, 10, 15, 20, 25, 30, 40, 60)


@dataclass(frozen=True)
class TileSize:
    """A written tree tile: index, number of trees, bytes."""

    tile: tuple[int, int]
    trees: int
    bytes: int


def _utm(tree: OfficialTree) -> tuple[float, float]:
    return _TO_UTM.transform(ORIGIN_LON + tree.x / METRES_PER_DEG_LON, ORIGIN_LAT - tree.z / METRES_PER_DEG_LAT)


def dgm_at(tiles: Sequence[DgmTile], east: float, north: float) -> float | None:
    """DGM1 height of the cell that holds the point, or None outside the tiles."""
    for tile in tiles:
        rows, columns = tile.heights.shape
        col = math.floor((east - tile.east) / tile.cell)
        row = math.floor((tile.north - north) / tile.cell)
        if 0 <= col < columns and 0 <= row < rows:
            value = float(tile.heights[row, col])
            return None if math.isnan(value) else value
    return None


def _fmt(value: float, digits: int = 1) -> str:
    return f'{value:,.{digits}f}'.replace(',', ' ').replace('.', ',')


def _count(value: int) -> str:
    return f'{value:,}'.replace(',', ' ')


def report(
    trees: Sequence[OfficialTree],
    scene: Scene,
    osm: OsmData,
    dgm_tiles: Sequence[DgmTile],
    tile_sizes: Sequence[TileSize],
    source: str,
    extent: Extent = EXTENT,
) -> str:
    """Markdown report; ``trees`` are all trees read from the file (extent plus margin), ``scene`` the built scene."""
    inside = [t for t in trees if extent.x0 <= t.x <= extent.x1 and extent.z0 <= t.z <= extent.z1]
    stats = scene.stats
    points = [Point(t.x, t.z) for t in inside]
    index = STRtree(points)
    heights = np.array([t.height for t in inside]) if inside else np.zeros(1)

    def hits(geometry: object) -> set[int]:
        return {int(k) for k in index.query(geometry, predicate='intersects')} if inside else set()

    forest = [a.polygon for a in scene.areas if a.kind == 'forest']
    scrub = [a.polygon for a in scene.areas if a.kind == 'scrub']
    in_forest = hits(unary_union(forest)) if forest else set()
    in_scrub = hits(unary_union(scrub)) if scrub else set()
    forests_with = sum(1 for p in forest if hits(p))
    forest_area = sum(p.area for p in forest) / 10_000
    water_lines = []
    roads = []
    rails = []
    for way in osm.ways:
        line = osm.way_points(way)
        if len(line) < 2:
            continue
        tags = way.tags
        if tags.get('waterway'):
            water_lines.append(LineString(line).buffer(_waterway_width(tags) / 2))
        if tags.get('highway') in HIGHWAY_WIDTH:
            roads.append(LineString(line).buffer(HIGHWAY_WIDTH[tags['highway']] / 2))
        if tags.get('railway') == 'rail':
            rails.append(LineString(line).buffer(RAIL_HALF_WIDTH))
    water_areas = [a.polygon for a in scene.areas if a.kind in ('water', 'pool')]
    on_water = hits(unary_union(water_lines + water_areas)) if water_lines or water_areas else set()
    on_roads = hits(unary_union(roads)) if roads else set()
    on_rails = hits(unary_union(rails)) if rails else set()

    osm_trees = sorted(
        (osm.nodes[n] for n, tags in osm.node_tags.items() if tags.get('natural') == 'tree'),
        key=lambda p: (p[1], p[0]),
    )
    osm_trees = [p for p in osm_trees if extent.x0 <= p[0] <= extent.x1 and extent.z0 <= p[1] <= extent.z1]

    out = ['# Einzelbäume der Bayerischen Vermessungsverwaltung: Prüfbericht', '']
    out.append(f'Quelle: `{source}` (CC BY 4.0). Ausschnitt `BOUNDS`: x {extent.x0:g} bis {extent.x1:g} m, z {extent.z0:g} bis {extent.z1:g} m.')
    out.append('Erzeugt von `python -m scripts.city.build … --trees … --trees-report var/trees-report.md`.')
    out += ['', '## Zahlen', '']
    out.append('| Was | Zahl |')
    out.append('|---|---:|')
    rows = [
        ('Amtliche Bäume in `BOUNDS` (in der Datei)', len(inside)),
        ('davon im Grundriss eines Gebäudes, weggelassen', stats.get('trees_official_in_building', 0)),
        ('davon doppelt (gleicher Dezimeter), zusammengefasst', stats.get('trees_official_duplicates', 0)),
        ('**Amtliche Bäume übernommen** (`trees/*.bin`)', stats.get('trees_official', 0)),
        ('davon mit schmalerer Krone, weil ein Haus näher steht', stats.get('trees_official_narrowed', 0)),
        ('Einzelbäume aus OpenStreetMap (`natural=tree`) in `BOUNDS`', len(osm_trees)),
        (f'davon ersetzt: amtlicher Baum im Umkreis von {OSM_TREE_RADIUS:g} m', stats.get('trees_osm_replaced', 0)),
        ('**Einzelbäume aus OpenStreetMap übernommen**', stats.get('trees_osm_kept', 0)),
        ('**Gezeichnete Bäume** (nur Wald und Gebüsch ohne amtlichen Baum)', stats.get('trees_woodland', 0)),
        ('Bäume im Bild insgesamt', stats.get('trees_official', 0) + stats.get('trees', 0)),
    ]
    out += [f'| {label} | {_count(int(value))} |' for label, value in rows]
    out += ['', '## Höhen', '']
    if inside:
        low, q1, median, q3, high = (float(v) for v in np.percentile(heights, [0, 25, 50, 75, 100]))
        out.append(
            f'Kleinster {_fmt(low)} m, unteres Viertel {_fmt(q1)} m, Median {_fmt(median)} m, oberes Viertel {_fmt(q3)} m, '
            f'größter {_fmt(high)} m. Nie unter 5,5 m: Das Amt erkennt Bäume erst ab dieser Höhe.'
        )
        out += ['', '| Höhe | Bäume | Kronenradius (geschätzt) |', '|---|---:|---|']
        for lo, hi in zip(HEIGHT_BINS, HEIGHT_BINS[1:], strict=False):
            count = int(((heights >= lo) & (heights < hi)).sum())
            crown = f'{_fmt(crown_radius(lo))} bis {_fmt(crown_radius(hi))} m'
            out.append(f'| {_fmt(lo)} bis unter {_fmt(hi)} m | {_count(count)} | {crown} |')
        out.append('')
        out.append(
            f'Krone: Radius = 0,2 × Höhe + 0,8 m, mindestens {_fmt(CROWN_MIN)} m, höchstens {_fmt(CROWN_MAX)} m (`crown_radius` in '
            '`scripts/city/trees.py`); steht ein Haus näher, das höher ist als der unterste Rand der Krone, wird sie schmaler.'
        )
    out += ['', '## Bedeutung der zwei Höhen', '']
    sample = inside[::SAMPLE_EVERY]
    diffs = []
    for tree in sample:
        value = dgm_at(dgm_tiles, *_utm(tree))
        if value is not None:
            diffs.append(tree.ground - value)
    if diffs:
        d = np.array(diffs)
        out.append(
            f'Stichprobe: jeder {SAMPLE_EVERY}. Baum in `BOUNDS`, {len(d)} Bäume mit DGM1-Zelle. `dgmhoehe` minus DGM1 (1-m-Zelle '
            f'am Punkt): Median {_fmt(float(np.median(d)), 2)} m, 95 % der Bäume innerhalb ±{_fmt(float(np.percentile(np.abs(d), 95)), 2)} m, '
            f'größte Abweichung {_fmt(float(np.max(np.abs(d))), 2)} m.'
        )
        out.append(
            'Also ist `dgmhoehe` die Bodenhöhe am Baum in Metern über NHN aus demselben Geländemodell, und `baumhoehe` '
            '(5,5 bis rund 40 m, nie unter der Erkennungsgrenze von 5,5 m) die Höhe des Baums über diesem Boden in Metern. '
            'Im Bild steht jeder Baum auf unserem Gelände; `dgmhoehe` wird nicht übernommen.'
        )
    else:
        out.append('Keine DGM1-Kacheln: `dgmhoehe` nicht gegen das Geländemodell geprüft.')
    out += ['', '## Wo die Bäume stehen', '']
    out.append('| Lage (Punkt des Baums) | Bäume | Anteil |')
    out.append('|---|---:|---:|')
    total = max(1, len(inside))
    for label, found in (
        ('im Wald (OSM-Fläche Wald)', len(in_forest)),
        ('im Gebüsch (OSM-Fläche Gebüsch)', len(in_scrub)),
        ('im Grundriss eines Gebäudes (weggelassen)', stats.get('trees_official_in_building', 0)),
        ('auf Wasser (Wasserlauf in seiner Breite oder Wasserfläche)', len(on_water)),
        (f'auf Gleisen (±{_fmt(RAIL_HALF_WIDTH)} m um die Gleisachse)', len(on_rails)),
        ('auf Straßen und Wegen (in der gezeichneten Breite)', len(on_roads)),
    ):
        out.append(f'| {label} | {_count(int(found))} | {_fmt(100 * found / total)} % |')
    out.append('')
    if forest:
        out.append(
            f'Wald: {len(forest)} Flächen mit zusammen {_fmt(forest_area)} ha, {forests_with} davon mit amtlichen Bäumen '
            f'({_fmt(len(in_forest) / max(forest_area, 1e-9), 0)} Bäume je Hektar). Anders als die Webkarte des Amts '
            'enthält die Datei Bäume im Wald. Gezeichnet wird deshalb nur in Wald- und Gebüschflächen ohne einen einzigen '
            f'amtlichen Baum ({stats.get("woodland_areas_with_official", 0)} Flächen mit amtlichen Bäumen bleiben ohne gezeichnete).'
        )
    out.append(
        'Bäume auf Wasser, Straßen und Gleisen bleiben stehen: Gemessen ist die Spitze der Krone, und eine Krone ragt oft über '
        'Bach, Gehweg oder Böschung. Nur Bäume mitten in einem Gebäude fehlen, weil Haus und Krone sich sonst durchdringen.'
    )
    out += ['', '## Einzelbäume aus OpenStreetMap', '']
    out.append(f'Abstand jedes Baums mit `natural=tree` zum nächsten amtlichen Baum; bis {OSM_TREE_RADIUS:g} m gilt er als derselbe Baum.')
    out += ['', '| x (m) | z (m) | nächster amtlicher Baum | dessen Höhe | übernommen |', '|---:|---:|---:|---:|---|']
    for x, z in osm_trees:
        if inside:
            k = int(index.nearest(Point(x, z)))
            near = inside[k]
            distance = math.hypot(near.x - x, near.z - z)
            kept = 'OSM' if distance > OSM_TREE_RADIUS else 'amtlich'
            out.append(f'| {_fmt(x)} | {_fmt(z)} | {_fmt(distance)} m | {_fmt(near.height)} m | {kept} |')
        else:
            out.append(f'| {_fmt(x)} | {_fmt(z)} | – | – | OSM |')
    out += ['', '## Kacheln', '']
    if tile_sizes:
        biggest = max(tile_sizes, key=lambda t: (t.bytes, t.trees))
        out.append(
            f'{len(tile_sizes)} Kacheln `trees/x{{i}}z{{j}}.bin`, zusammen {_count(sum(t.bytes for t in tile_sizes))} Byte. '
            f'Größte: `x{biggest.tile[0]}z{biggest.tile[1]}` mit {_count(biggest.trees)} Bäumen und {_count(biggest.bytes)} Byte.'
        )
        per_tile = Counter(tile_of(quantize(t.x), quantize(t.z)) for t in inside)
        top = ', '.join(f'`x{i}z{j}` {_count(n)}' for (i, j), n in per_tile.most_common(5))
        out.append(f'Meiste Bäume in der Datei je Kachel: {top}.')
    return '\n'.join(out)
