"""Roads under railway bridges, from OpenStreetMap (ODbL), written as a section of ``osm/trains.bin``.

OpenStreetMap tags the bridge on the railway (``railway=rail bridge=yes layer=1``); the road below often carries no tag
of its own (Taubentalstraße only has ``maxheight``, Südostspange nothing). An underpass is therefore found
geometrically: a road that crosses a railway bridge without sharing a node with it. Roads tagged ``tunnel=yes`` under a
railway count as well (Holzheystraße); until now they were left out of the tiles entirely.

For each underpass the file holds the crossing point, the clearance (``maxheight``, else 4.5 m) and the road on both
sides of the crossing as one line (following the connected road ways, up to :data:`RAMP` metres each way). The browser
cuts the ground along that line down below the bridge and draws the bridge on top (``engine/groundModel.ts``).
"""

from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass

from shapely.geometry import LineString, MultiPoint, Point

from .geo import quantize
from .osm import OsmData, Tags, Way

#: Section type in ``trains.bin`` (after the train paths, see ``FORMAT.md``).
SECTION_UNDERPASSES = 14

#: Road on each side of the crossing that the file keeps (metres); the ramps of the cut lie within it.
RAMP = 120.0
#: Clearance without ``maxheight`` (metres): the usual minimum for roads under railway bridges.
DEFAULT_CLEARANCE = 4.5
#: Crossings of the same road closer than this (metres) are one underpass (one bridge per track).
MERGE = 25.0

#: Roads that may pass under a railway bridge; with ``tunnel=yes`` only those for cars (a footway tunnel at the
#: station stays a tunnel).
ROADS = frozenset(
    {
        'primary',
        'primary_link',
        'secondary',
        'secondary_link',
        'tertiary',
        'tertiary_link',
        'residential',
        'unclassified',
        'living_street',
        'road',
        'service',
        'track',
        'footway',
        'cycleway',
        'path',
        'pedestrian',
    }
)
CAR_ROADS = frozenset(ROADS - {'service', 'track', 'footway', 'cycleway', 'path', 'pedestrian'})


@dataclass(frozen=True)
class Underpass:
    """A road under the railway: way id of the road at the crossing, clearance and points in decimetres."""

    way: str
    clearance: int
    crossing: tuple[int, int]
    line: list[tuple[int, int]]


def parse_clearance(value: str | None) -> float | None:
    """``maxheight`` in metres (``3.3``, ``3,3 m``); symbolic values (``default``, ``none``) give ``None``."""
    if value is None:
        return None
    match = re.fullmatch(r'\s*(\d+(?:[.,]\d+)?)\s*(?:m)?\s*', value)
    if match is None:
        return None
    metres = float(match.group(1).replace(',', '.'))
    return metres if 1.5 <= metres <= 10 else None


def _is_bridge(tags: Tags) -> bool:
    return tags.get('railway') == 'rail' and tags.get('bridge') not in (None, 'no')


def _road(tags: Tags) -> bool:
    return tags.get('highway') in ROADS and tags.get('area') != 'yes' and tags.get('tunnel') != 'building_passage'


def _crossings(road: LineString, rail: LineString) -> list[Point]:
    hit = road.intersection(rail)
    if hit.is_empty:
        return []
    if isinstance(hit, Point):
        return [hit]
    if isinstance(hit, MultiPoint):
        return list(hit.geoms)
    # Overlapping lines: no crossing in the usual sense
    return []


def _chain(osm: OsmData, way: Way, by_node: dict[str, list[Way]], crossing: Point) -> list[tuple[float, float]]:
    """The road through the crossing, extended over connected road ways up to RAMP metres on each side."""

    def extend(end: str, previous: Way, points: list[tuple[float, float]], length: float) -> list[tuple[float, float]]:
        seen = {previous.id}
        current_end = end
        while length < RAMP:
            options = [w for w in by_node.get(current_end, []) if w.id not in seen and _road(w.tags)]
            if not options:
                break
            # Straight on: the way whose first segment continues the direction best
            here = osm.nodes[current_end]
            back = points[-2] if len(points) > 1 else here
            heading = math.atan2(here[1] - back[1], here[0] - back[0])

            def turn(candidate: Way) -> float:
                refs = candidate.refs if candidate.refs[0] == current_end else candidate.refs[::-1]
                nxt = osm.nodes.get(refs[1]) if len(refs) > 1 else None
                if nxt is None:
                    return math.pi
                angle = math.atan2(nxt[1] - here[1], nxt[0] - here[0]) - heading
                return abs((angle + math.pi) % (2 * math.pi) - math.pi)

            best = min(options, key=lambda w: (turn(w), w.id))
            if turn(best) > math.pi / 3:
                break
            refs = best.refs if best.refs[0] == current_end else best.refs[::-1]
            for ref in refs[1:]:
                if ref not in osm.nodes:
                    continue
                point = osm.nodes[ref]
                length += math.dist(points[-1], point)
                points.append(point)
            seen.add(best.id)
            current_end = refs[-1]
        return points

    own = [osm.nodes[n] for n in way.refs if n in osm.nodes]
    line = LineString(own)
    at = line.project(crossing)
    forward = extend(way.refs[-1], way, list(own), line.length - at)
    backward = extend(way.refs[0], way, list(own[::-1]), at)
    full = LineString(backward[::-1][: -len(own)] + forward)
    at = full.project(crossing)
    start, end = max(0.0, at - RAMP), min(full.length, at + RAMP)
    steps = max(2, math.ceil((end - start) / 5) + 1)
    return [(full.interpolate(start + (end - start) * k / (steps - 1)).x, full.interpolate(start + (end - start) * k / (steps - 1)).y) for k in range(steps)]


def find_underpasses(osm: OsmData) -> list[Underpass]:
    """All roads under railway bridges (and car roads tagged tunnel under a railway), one per crossing."""
    rails: list[tuple[Way, LineString, bool]] = []
    for way in osm.ways:
        if way.tags.get('railway') != 'rail':
            continue
        points = osm.way_points(way)
        if len(points) >= 2:
            rails.append((way, LineString(points), _is_bridge(way.tags)))
    by_node: dict[str, list[Way]] = defaultdict(list)
    for way in osm.ways:
        if _road(way.tags):
            for ref in (way.refs[0], way.refs[-1]):
                by_node[ref].append(way)
    found: list[tuple[Way, Point]] = []
    for way in osm.ways:
        tags = way.tags
        if not _road(tags):
            continue
        tunnel = tags.get('tunnel') == 'yes'
        if tunnel and tags.get('highway') not in CAR_ROADS:
            continue
        points = osm.way_points(way)
        if len(points) < 2:
            continue
        road = LineString(points)
        refs = set(way.refs)
        for rail, line, bridge in rails:
            if not (bridge or tunnel) or refs & set(rail.refs):
                continue
            for point in _crossings(road, line):
                found.append((way, point))
    result: list[Underpass] = []
    taken: list[Point] = []
    for way, point in sorted(found, key=lambda item: (item[0].id, round(item[1].x, 1), round(item[1].y, 1))):
        if any(point.distance(other) < MERGE for other in taken):
            continue
        taken.append(point)
        clearance = parse_clearance(way.tags.get('maxheight')) or DEFAULT_CLEARANCE
        line = _chain(osm, way, by_node, point)
        result.append(Underpass(way.id, quantize(clearance), (quantize(point.x), quantize(point.y)), [(quantize(x), quantize(z)) for x, z in line]))
    result.sort(key=lambda u: (u.crossing[1], u.crossing[0], u.way))
    return result
