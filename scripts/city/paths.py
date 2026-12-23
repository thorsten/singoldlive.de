"""Path network for walking and cycling routes from OpenStreetMap (ODbL), written to ``osm/paths.bin``.

The browser plans routes on this graph itself (A*, ``frontend/src/engine/route``); no address or route leaves the
device. Graph nodes sit only at junctions, dead ends, level crossings and where the attributes of a way change; the
points in between are kept as the polyline of the edge. Every edge carries its length, street name, class, surface,
lighting, steps, underpass or bridge and the access for foot and bicycle in both directions.

Access follows the tags ``access``, ``foot`` and ``bicycle``; the more specific tag wins. ``private`` ways stay in the
graph with a flag: the router uses them only at the start or the end of a route. Only the largest connected part of the
public foot network is kept (the extract ends at the town border), together with the ways attached to it.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field

from shapely.geometry import Point, Polygon

from .binary import Writer, header, section
from .geo import quantize
from .osm import OsmData, Tags

#: Section types of ``paths.bin`` (after the sections of the tiles, see ``FORMAT.md``).
SECTION_NAMES = 10
SECTION_NODES = 11
SECTION_EDGES = 12
SECTION_PLATFORMS = 13

#: ``highway`` values that never become part of the network.
SKIPPED = frozenset({'proposed', 'construction', 'platform', 'abandoned', 'razed', 'motorway', 'motorway_link'})

#: Edge class codes by ``highway`` value; anything else is 12 (other).
CLASSES: dict[str, int] = {
    'primary': 1,
    'primary_link': 1,
    'secondary': 1,
    'secondary_link': 1,
    'trunk': 1,
    'tertiary': 2,
    'tertiary_link': 2,
    'residential': 3,
    'unclassified': 3,
    'living_street': 3,
    'road': 3,
    'pedestrian': 4,
    'service': 5,
    'track': 6,
    'footway': 7,
    'path': 8,
    'cycleway': 9,
    'steps': 10,
    'bridleway': 11,
}
OTHER_CLASS = 12

#: Ways that are foot paths: bicycles only where ``bicycle`` allows them.
FOOT_ONLY = frozenset({'footway', 'pedestrian', 'steps', 'bridleway', 'corridor'})

PAVED = frozenset({'paved', 'asphalt', 'paving_stones', 'concrete', 'concrete:plates', 'concrete:lanes', 'sett', 'chipseal', 'metal', 'wood'})
UNPAVED = frozenset({'compacted', 'grass', 'gravel', 'fine_gravel', 'pebblestone', 'ground', 'unpaved', 'dirt', 'earth', 'mud', 'sand', 'grass_paver', 'woodchips', 'rock'})

# Edge flags (``uvar`` bit field), see FORMAT.md.
FOOT = 1 << 0
BIKE_FORWARD = 1 << 1
BIKE_BACKWARD = 1 << 2
FOOT_PRIVATE = 1 << 3
BIKE_PRIVATE = 1 << 4
DISMOUNT = 1 << 5
LIT = 1 << 6
UNLIT = 1 << 7
PAVED_FLAG = 1 << 8
UNPAVED_FLAG = 1 << 9
STEPS = 1 << 10
TUNNEL = 1 << 11
BRIDGE = 1 << 12

#: Node flag: railway level crossing (the router adds a waiting time and names it).
LEVEL_CROSSING = 1

ALLOWED = frozenset({'yes', 'designated', 'permissive', 'destination', 'customers', 'delivery', 'official'})
FORBIDDEN = frozenset({'no', 'use_sidepath', 'agricultural', 'forestry', 'discouraged'})


def _access(specific: str | None, general: str | None, default: str) -> str:
    """Resolve the access of one mode: ``yes``, ``no``, ``private`` or ``dismount``. The more specific tag wins."""
    for value in (specific, general):
        if value is None:
            continue
        if value == 'private':
            return 'private'
        if value == 'dismount':
            return 'dismount'
        if value in FORBIDDEN:
            return 'no'
        if value in ALLOWED:
            return 'yes'
    return default


def foot_access(tags: Tags) -> str:
    """Access on foot: ``yes``, ``no`` or ``private``. Cycleways without ``foot`` are not for walking."""
    highway = tags.get('highway', '')
    default = 'no' if highway == 'cycleway' else 'yes'
    result = _access(tags.get('foot'), tags.get('access'), default)
    return 'yes' if result == 'dismount' else result


def bike_access(tags: Tags) -> str:
    """Access by bicycle: ``yes``, ``no``, ``private`` or ``dismount`` (push the bike). Never on steps."""
    highway = tags.get('highway', '')
    if highway == 'steps':
        return 'no'
    default = 'no' if highway in FOOT_ONLY else 'yes'
    return _access(tags.get('bicycle'), tags.get('access'), default)


def bike_oneway(tags: Tags) -> int:
    """Direction for bicycles: 0 both, 1 only along the way, -1 only against it."""
    value = tags.get('oneway:bicycle')
    if value is None:
        value = tags.get('oneway')
        if value is None and tags.get('junction') in ('roundabout', 'circular'):
            value = 'yes'
        if tags.get('cycleway') in ('opposite', 'opposite_lane', 'opposite_track'):
            value = 'no'
    if value in ('yes', '1', 'true'):
        return 1
    if value == '-1':
        return -1
    return 0


def edge_flags(tags: Tags) -> int:
    """All flags of a way that do not depend on direction, plus foot and bicycle access in both directions."""
    flags = 0
    foot = foot_access(tags)
    bike = bike_access(tags)
    if foot != 'no':
        flags |= FOOT
    if foot == 'private':
        flags |= FOOT_PRIVATE
    if bike != 'no':
        oneway = bike_oneway(tags)
        if oneway >= 0:
            flags |= BIKE_FORWARD
        if oneway <= 0:
            flags |= BIKE_BACKWARD
    if bike == 'private':
        flags |= BIKE_PRIVATE
    if bike == 'dismount':
        flags |= DISMOUNT
    lit = tags.get('lit')
    if lit in ('yes', '24/7', 'automatic', 'limited'):
        flags |= LIT
    elif lit == 'no':
        flags |= UNLIT
    surface = tags.get('surface', '')
    if surface in PAVED:
        flags |= PAVED_FLAG
    elif surface in UNPAVED or tags.get('highway') == 'track':
        flags |= UNPAVED_FLAG
    if tags.get('highway') == 'steps':
        flags |= STEPS
    if tags.get('tunnel') in ('yes', 'building_passage', 'culvert') or tags.get('layer', '').startswith('-'):
        flags |= TUNNEL
    elif tags.get('bridge') not in (None, 'no'):
        flags |= BRIDGE
    return flags


def is_network_way(tags: Tags) -> bool:
    """A way of the network: a ``highway`` line someone may walk or cycle on."""
    highway = tags.get('highway')
    if highway is None or highway in SKIPPED or tags.get('area') == 'yes':
        return False
    return edge_flags(tags) & (FOOT | BIKE_FORWARD | BIKE_BACKWARD) != 0


def _private_for_foot(flags: int) -> bool:
    return flags & FOOT_PRIVATE != 0


@dataclass
class Edge:
    """An edge between two graph nodes (indices), with the points in between in decimetres."""

    a: int
    b: int
    flags: int
    kind: int
    name: int
    length: int
    inner: list[tuple[int, int]]


@dataclass
class PathNetwork:
    """The graph as written to ``paths.bin``: nodes in decimetres, edges, street names, platform targets."""

    nodes: list[tuple[int, int, int]] = field(default_factory=list)
    edges: list[Edge] = field(default_factory=list)
    names: list[str] = field(default_factory=list)
    platforms: list[tuple[int, int, int]] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)


Segment = tuple[str, str, int, int, int]  # node a, node b, way index, flags, kind


def _components(adjacency: dict[str, set[str]], members: set[str]) -> list[set[str]]:
    seen: set[str] = set()
    parts: list[set[str]] = []
    for start in sorted(members):
        if start in seen:
            continue
        part = {start}
        stack = [start]
        seen.add(start)
        while stack:
            node = stack.pop()
            for other in adjacency[node]:
                if other not in seen and other in members:
                    seen.add(other)
                    part.add(other)
                    stack.append(other)
        parts.append(part)
    parts.sort(key=lambda p: (-len(p), min(p)))
    return parts


def _public_foot_stats(osm: OsmData, ways: list[tuple[list[str], Tags, int]]) -> tuple[dict[str, int], set[str]]:
    """Check values of the public foot network (docs/PLAN.md): nodes, junctions and ends, length, largest part."""
    adjacency: dict[str, set[str]] = defaultdict(set)
    length = 0.0
    for refs, _tags, flags in ways:
        if flags & FOOT == 0 or flags & FOOT_PRIVATE:
            continue
        for a, b in zip(refs, refs[1:], strict=False):
            adjacency[a].add(b)
            adjacency[b].add(a)
            length += math.dist(osm.nodes[a], osm.nodes[b])
    members = set(adjacency)
    parts = _components(adjacency, members)
    largest = parts[0] if parts else set()
    stats = {
        'paths_foot_nodes': len(members),
        'paths_foot_junctions': sum(1 for n in members if len(adjacency[n]) != 2),
        'paths_foot_m': round(length),
        'paths_foot_largest_permille': round(1000 * len(largest) / len(members)) if members else 0,
    }
    return stats, largest


def build_paths(osm: OsmData) -> PathNetwork:
    """Build the routing graph from the extract."""
    level_crossings = {n for n, t in osm.node_tags.items() if t.get('railway') in ('level_crossing', 'crossing')}
    ways: list[tuple[list[str], Tags, int]] = []
    for way in osm.ways:
        if not is_network_way(way.tags):
            continue
        refs: list[str] = []
        for ref in way.refs:
            if ref in osm.nodes and (not refs or refs[-1] != ref):
                refs.append(ref)
        if len(refs) >= 2:
            ways.append((refs, way.tags, edge_flags(way.tags)))

    stats, largest = _public_foot_stats(osm, ways)

    # Keep the part of the whole network (foot or bicycle, public or private) that holds the largest public foot part
    adjacency: dict[str, set[str]] = defaultdict(set)
    for refs, _tags, _flags in ways:
        for a, b in zip(refs, refs[1:], strict=False):
            adjacency[a].add(b)
            adjacency[b].add(a)
    anchor = min(largest) if largest else None
    keep: set[str] = set()
    if anchor is not None:
        keep = next(p for p in _components(adjacency, set(adjacency)) if anchor in p)
    ways = [w for w in ways if w[0][0] in keep]

    # Split points: degree other than 2, level crossings, and nodes where two ways with different attributes meet
    degree: dict[str, int] = defaultdict(int)
    signature: dict[str, set[tuple[int, int, str]]] = defaultdict(set)
    for refs, tags, flags in ways:
        key = (flags, CLASSES.get(tags.get('highway', ''), OTHER_CLASS), tags.get('name', ''))
        for k, ref in enumerate(refs):
            degree[ref] += 1 if k in (0, len(refs) - 1) else 2
            signature[ref].add(key)
    split = {n for n in degree if degree[n] != 2 or n in level_crossings or len(signature[n]) > 1}
    for refs, _tags, _flags in ways:
        split.add(refs[0])
        split.add(refs[-1])

    names = sorted({tags['name'] for _refs, tags, _flags in ways if tags.get('name')})
    name_index = {name: k + 1 for k, name in enumerate(names)}

    points = {n: (quantize(osm.nodes[n][0]), quantize(osm.nodes[n][1])) for n in split}
    order = sorted(points, key=lambda n: (points[n][1], points[n][0], n))
    index = {n: k for k, n in enumerate(order)}
    network = PathNetwork(names=names, stats=stats)
    network.nodes = [(*points[n], LEVEL_CROSSING if n in level_crossings else 0) for n in order]

    for refs, tags, flags in ways:
        kind = CLASSES.get(tags.get('highway', ''), OTHER_CLASS)
        name = name_index.get(tags.get('name', ''), 0)
        start = 0
        for k in range(1, len(refs)):
            if refs[k] not in split:
                continue
            chain = refs[start : k + 1]
            length = sum(math.dist(osm.nodes[p], osm.nodes[q]) for p, q in zip(chain, chain[1:], strict=False))
            inner = [(quantize(osm.nodes[n][0]), quantize(osm.nodes[n][1])) for n in chain[1:-1]]
            a, b = index[chain[0]], index[chain[-1]]
            edge_flags_value = flags
            if a > b:
                # Store every edge from the smaller to the larger node index; the bicycle directions swap with it
                a, b = b, a
                inner.reverse()
                forward = flags & BIKE_FORWARD
                backward = flags & BIKE_BACKWARD
                edge_flags_value = flags & ~(BIKE_FORWARD | BIKE_BACKWARD)
                edge_flags_value |= (BIKE_BACKWARD if forward else 0) | (BIKE_FORWARD if backward else 0)
            network.edges.append(Edge(a, b, edge_flags_value, kind, name, max(1, quantize(length)), inner))
            start = k
    network.edges.sort(key=lambda e: (e.a, e.b, e.flags, e.kind, e.name, e.length, e.inner))
    network.platforms = _platforms(osm, network)
    network.stats['paths_nodes'] = len(network.nodes)
    network.stats['paths_edges'] = len(network.edges)
    network.stats['paths_private_ways'] = sum(1 for _r, _t, f in ways if _private_for_foot(f))
    return network


def _platforms(osm: OsmData, network: PathNetwork) -> list[tuple[int, int, int]]:
    """Target point per railway platform (``ref``): the edge point inside the platform closest to its middle.

    The island platform of tracks 2 and 3 is reached only through the underpass; its point is where the stairs come up.
    """
    found: list[tuple[int, int, int]] = []
    for way in osm.ways:
        tags = way.tags
        ref = tags.get('ref', '')
        if tags.get('railway') != 'platform' or not ref.isdigit():
            continue
        outline = osm.way_points(way)
        if len(outline) < 3:
            continue
        polygon = Polygon(outline).buffer(1.5)
        middle = polygon.centroid
        best: tuple[float, tuple[int, int]] | None = None
        for edge in network.edges:
            if edge.flags & FOOT == 0 or edge.flags & FOOT_PRIVATE:
                continue
            line = [network.nodes[edge.a][:2], *edge.inner, network.nodes[edge.b][:2]]
            for x, z in line:
                spot = Point(x / 10, z / 10)
                if polygon.contains(spot):
                    distance = spot.distance(middle)
                    if best is None or distance < best[0]:
                        best = (distance, (x, z))
        if best is not None:
            found.append((int(ref), *best[1]))
    found.sort()
    return found


def encode_paths(network: PathNetwork) -> bytes:
    """``paths.bin``: header (tile 0, 0), then names, nodes, edges and platforms (see ``FORMAT.md``)."""
    out = header('osm', (0, 0))
    names = Writer()
    for name in network.names:
        data = name.encode('utf-8')
        names.uvar(len(data))
        names.buffer.extend(data)
    out += section(SECTION_NAMES, len(network.names), names.bytes())
    nodes = Writer()
    last = (0, 0)
    for x, z, flags in network.nodes:
        nodes.svar(x - last[0])
        nodes.svar(z - last[1])
        nodes.u8(flags)
        last = (x, z)
    out += section(SECTION_NODES, len(network.nodes), nodes.bytes())
    edges = Writer()
    previous = 0
    for edge in network.edges:
        edges.uvar(edge.a - previous)
        edges.uvar(edge.b - edge.a)
        edges.uvar(edge.flags)
        edges.u8(edge.kind)
        edges.uvar(edge.name)
        edges.uvar(edge.length)
        edges.polyline(edge.inner, network.nodes[edge.a][:2])
        previous = edge.a
    out += section(SECTION_EDGES, len(network.edges), edges.bytes())
    platforms = Writer()
    for ref, x, z in network.platforms:
        platforms.uvar(ref)
        platforms.svar(x)
        platforms.svar(z)
    if network.platforms:
        out += section(SECTION_PLATFORMS, len(network.platforms), platforms.bytes())
    return out


def decode_paths(data: bytes) -> PathNetwork:
    """Reference reader for ``paths.bin``; the inverse of :func:`encode_paths` (without the statistics)."""
    from .binary import iter_sections, read_header

    read_header(data)
    network = PathNetwork()
    for kind, count, reader in iter_sections(data):
        if kind == SECTION_NAMES:
            for _ in range(count):
                length = reader.uvar()
                network.names.append(reader.data[reader.offset : reader.offset + length].decode('utf-8'))
                reader.offset += length
        elif kind == SECTION_NODES:
            x = z = 0
            for _ in range(count):
                x += reader.svar()
                z += reader.svar()
                network.nodes.append((x, z, reader.u8()))
        elif kind == SECTION_EDGES:
            a = 0
            for _ in range(count):
                a += reader.uvar()
                b = a + reader.uvar()
                flags = reader.uvar()
                edge_kind = reader.u8()
                name = reader.uvar()
                length = reader.uvar()
                inner = reader.polyline(network.nodes[a][:2])
                network.edges.append(Edge(a, b, flags, edge_kind, name, length, inner))
        elif kind == SECTION_PLATFORMS:
            for _ in range(count):
                network.platforms.append((reader.uvar(), reader.svar(), reader.svar()))
    return network
