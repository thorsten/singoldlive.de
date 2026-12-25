"""Road network for the cars drawn in the town, from OpenStreetMap (ODbL), written to ``osm/roads.bin``.

The cars are decoration (docs/PLAN.md, section 5): no traffic count stands behind them. What the network gives them is
where they may drive and how fast: public roads only, one-way streets in their direction, the speed limit from
``maxspeed`` (30 zones, 50 elsewhere in town) and walking pace in living streets (``highway=living_street``,
verkehrsberuhigter Bereich). A limit with a time window (``maxspeed:conditional``, e.g. 30 in front of a school
from 07:00 to 17:00) travels along. Graph nodes sit only at junctions, dead ends and where speed, direction or class
change; the points in between are kept as the polyline of the edge.
"""

from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field

from .binary import Writer, header, section
from .geo import quantize
from .osm import OsmData, Tags

#: Section types of ``roads.bin`` (see ``FORMAT.md``).
SECTION_NODES = 21
SECTION_EDGES = 22

#: Road class codes by ``highway`` value. Service roads (parking aisles, driveways) and tracks carry no traffic.
CLASSES: dict[str, int] = {
    'trunk': 1,
    'primary': 1,
    'primary_link': 1,
    'secondary': 1,
    'secondary_link': 1,
    'tertiary': 2,
    'tertiary_link': 2,
    'residential': 3,
    'unclassified': 3,
    'road': 3,
    'living_street': 3,
}

# Edge flags (``u8`` bit field), see FORMAT.md.
FORWARD = 1 << 0
BACKWARD = 1 << 1
LIVING = 1 << 2
CONDITIONAL = 1 << 3

#: Speed in a living street: walking pace (StVO, Zeichen 325.1). The law names no number; 7 km/h is the usual reading.
WALKING_PACE = 7
#: Speed limit in built-up areas without a sign (StVO § 3); the extract barely leaves the town.
URBAN = 50
RURAL = 100

#: Symbolic ``maxspeed`` values.
SYMBOLIC = {
    'walk': WALKING_PACE,
    'DE:living_street': WALKING_PACE,
    'DE:urban': URBAN,
    'DE:zone30': 30,
    'DE:zone:30': 30,
    'DE:rural': RURAL,
    'none': RURAL,
}

FORBIDDEN = frozenset({'no', 'private', 'agricultural', 'forestry', 'delivery', 'customers', 'emergency'})

DAYS = ('Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su')
ALL_DAYS = (1 << 7) - 1
_CONDITION = re.compile(r'^\s*(\d+)\s*@\s*\(?\s*(?:([A-Z][a-z])(?:-([A-Z][a-z]))?\s+)?(\d\d):(\d\d)-(\d\d):(\d\d)\s*\)?\s*$')


@dataclass(frozen=True)
class Condition:
    """A speed limit that holds on some weekdays (bit 0 Monday) between two times (minutes of the day)."""

    speed: int
    days: int
    start: int
    end: int


def car_access(tags: Tags) -> bool:
    """Public road for cars: the most specific of ``motorcar``, ``motor_vehicle``, ``vehicle``, ``access`` decides."""
    for key in ('motorcar', 'motor_vehicle', 'vehicle', 'access'):
        value = tags.get(key)
        if value is None:
            continue
        return value not in FORBIDDEN
    return True


def is_road(tags: Tags) -> bool:
    """A way the drawn cars use."""
    return tags.get('highway') in CLASSES and tags.get('area') != 'yes' and car_access(tags)


def parse_speed(value: str | None) -> int | None:
    """``maxspeed`` in km/h; ``mph`` is converted, unknown values give ``None``."""
    if value is None:
        return None
    value = value.strip()
    if value in SYMBOLIC:
        return SYMBOLIC[value]
    match = re.fullmatch(r'(\d+)\s*(mph)?', value)
    if match is None:
        return None
    speed = int(match.group(1))
    if match.group(2):
        speed = round(speed * 1.609344)
    return min(speed, 250) if speed > 0 else None


def default_speed(tags: Tags) -> int:
    """Speed without a usable ``maxspeed``: walking pace in living streets, else the urban limit."""
    if tags.get('highway') == 'living_street':
        return WALKING_PACE
    return URBAN


def speeds(tags: Tags) -> tuple[int, int]:
    """Speed along the way and against it; ``maxspeed:forward`` / ``:backward`` before ``maxspeed``."""
    if tags.get('highway') == 'living_street':
        return WALKING_PACE, WALKING_PACE
    both = parse_speed(tags.get('maxspeed')) or default_speed(tags)
    forward = parse_speed(tags.get('maxspeed:forward')) or both
    backward = parse_speed(tags.get('maxspeed:backward')) or both
    return forward, backward


def parse_condition(value: str | None) -> Condition | None:
    """``maxspeed:conditional`` of the form ``30 @ (07:00-17:00)`` or ``30 @ (Mo-Fr 07:00-17:00)``; else ``None``."""
    if value is None:
        return None
    match = _CONDITION.match(value)
    if match is None:
        return None
    speed, first, last, h0, m0, h1, m1 = match.groups()
    days = ALL_DAYS
    if first is not None:
        if first not in DAYS or (last is not None and last not in DAYS):
            return None
        a = DAYS.index(first)
        b = DAYS.index(last) if last is not None else a
        days = sum(1 << (d % 7) for d in range(a, (b if b >= a else b + 7) + 1))
    start = int(h0) * 60 + int(m0)
    end = int(h1) * 60 + int(m1)
    if start >= 24 * 60 or end > 24 * 60:
        return None
    return Condition(int(speed), days, start, end)


def oneway(tags: Tags) -> int:
    """Direction for cars: 0 both, 1 only along the way, -1 only against it."""
    value = tags.get('oneway')
    if value is None and tags.get('junction') in ('roundabout', 'circular'):
        value = 'yes'
    if value in ('yes', '1', 'true'):
        return 1
    if value == '-1':
        return -1
    return 0


@dataclass(frozen=True)
class Attributes:
    """Everything an edge carries besides its geometry, in the direction the way is drawn."""

    flags: int
    kind: int
    forward: int
    backward: int
    condition: Condition | None

    def reversed(self) -> Attributes:
        flags = self.flags & ~(FORWARD | BACKWARD)
        flags |= (BACKWARD if self.flags & FORWARD else 0) | (FORWARD if self.flags & BACKWARD else 0)
        return Attributes(flags, self.kind, self.backward, self.forward, self.condition)


def attributes(tags: Tags) -> Attributes:
    direction = oneway(tags)
    flags = (FORWARD if direction >= 0 else 0) | (BACKWARD if direction <= 0 else 0)
    if tags.get('highway') == 'living_street':
        flags |= LIVING
    condition = None if flags & LIVING else parse_condition(tags.get('maxspeed:conditional'))
    if condition is not None:
        flags |= CONDITIONAL
    forward, backward = speeds(tags)
    return Attributes(flags, CLASSES[tags['highway']], forward, backward, condition)


@dataclass
class Edge:
    """An edge between two graph nodes (indices), with the points in between in decimetres."""

    a: int
    b: int
    attributes: Attributes
    length: int
    inner: list[tuple[int, int]]


@dataclass
class RoadNetwork:
    """The graph as written to ``roads.bin``: nodes in decimetres and edges."""

    nodes: list[tuple[int, int]] = field(default_factory=list)
    edges: list[Edge] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)


def _largest_part(ways: list[tuple[list[str], Attributes]]) -> set[str]:
    adjacency: dict[str, set[str]] = defaultdict(set)
    for refs, _attributes in ways:
        for a, b in zip(refs, refs[1:], strict=False):
            adjacency[a].add(b)
            adjacency[b].add(a)
    seen: set[str] = set()
    best: set[str] = set()
    for start in sorted(adjacency):
        if start in seen:
            continue
        part = {start}
        stack = [start]
        seen.add(start)
        while stack:
            for other in adjacency[stack.pop()]:
                if other not in seen:
                    seen.add(other)
                    part.add(other)
                    stack.append(other)
        if len(part) > len(best):
            best = part
    return best


def build_roads(osm: OsmData) -> RoadNetwork:
    """Build the road graph from the extract: the largest connected part of the public roads."""
    ways: list[tuple[list[str], Attributes]] = []
    for way in osm.ways:
        if not is_road(way.tags):
            continue
        refs: list[str] = []
        for ref in way.refs:
            if ref in osm.nodes and (not refs or refs[-1] != ref):
                refs.append(ref)
        if len(refs) >= 2:
            ways.append((refs, attributes(way.tags)))
    keep = _largest_part(ways)
    ways = [w for w in ways if w[0][0] in keep]

    degree: dict[str, int] = defaultdict(int)
    signature: dict[str, set[Attributes]] = defaultdict(set)
    for refs, attrs in ways:
        for k, ref in enumerate(refs):
            degree[ref] += 1 if k in (0, len(refs) - 1) else 2
            # A way and its reverse meet without a change; only real differences split
            signature[ref].add(min(attrs, attrs.reversed(), key=repr))
    split = {n for n in degree if degree[n] != 2 or len(signature[n]) > 1}
    for refs, _attrs in ways:
        split.add(refs[0])
        split.add(refs[-1])

    points = {n: (quantize(osm.nodes[n][0]), quantize(osm.nodes[n][1])) for n in split}
    order = sorted(points, key=lambda n: (points[n][1], points[n][0], n))
    index = {n: k for k, n in enumerate(order)}
    network = RoadNetwork(nodes=[points[n] for n in order])

    for refs, attrs in ways:
        start = 0
        for k in range(1, len(refs)):
            if refs[k] not in split:
                continue
            chain = refs[start : k + 1]
            length = sum(math.dist(osm.nodes[p], osm.nodes[q]) for p, q in zip(chain, chain[1:], strict=False))
            inner = [(quantize(osm.nodes[n][0]), quantize(osm.nodes[n][1])) for n in chain[1:-1]]
            a, b = index[chain[0]], index[chain[-1]]
            stored = attrs
            if a > b:
                # Every edge runs from the smaller to the larger node index; direction and speeds swap with it
                a, b = b, a
                inner.reverse()
                stored = attrs.reversed()
            network.edges.append(Edge(a, b, stored, max(1, quantize(length)), inner))
            start = k
    network.edges.sort(key=lambda e: (e.a, e.b, e.length, e.inner, repr(e.attributes)))
    network.stats = _stats(network)
    return network


def _stats(network: RoadNetwork) -> dict[str, int]:
    """Check values (docs/PLAN.md, section 6): edges, metres in total, in 30 zones, in living streets, one-way."""
    total = slow = living = 0
    one = 0
    conditional = 0
    for edge in network.edges:
        metres = edge.length / 10
        attrs = edge.attributes
        total += metres
        if attrs.flags & LIVING:
            living += metres
        elif max(attrs.forward, attrs.backward) <= 30:
            slow += metres
        if (attrs.flags & (FORWARD | BACKWARD)) != (FORWARD | BACKWARD):
            one += 1
        if attrs.flags & CONDITIONAL:
            conditional += 1
    return {
        'roads_edges': len(network.edges),
        'roads_m': round(total),
        'roads_30_m': round(slow),
        'roads_living_m': round(living),
        'roads_oneway_edges': one,
        'roads_conditional_edges': conditional,
    }


def encode_roads(network: RoadNetwork) -> bytes:
    """``roads.bin``: header (tile 0, 0), then nodes and edges (see ``FORMAT.md``)."""
    out = header('osm', (0, 0))
    nodes = Writer()
    last = (0, 0)
    for x, z in network.nodes:
        nodes.svar(x - last[0])
        nodes.svar(z - last[1])
        last = (x, z)
    out += section(SECTION_NODES, len(network.nodes), nodes.bytes())
    edges = Writer()
    previous = 0
    for edge in network.edges:
        attrs = edge.attributes
        edges.uvar(edge.a - previous)
        edges.uvar(edge.b - edge.a)
        edges.u8(attrs.flags)
        edges.u8(attrs.kind)
        edges.u8(attrs.forward)
        edges.u8(attrs.backward)
        if attrs.condition is not None:
            edges.u8(attrs.condition.speed)
            edges.u8(attrs.condition.days)
            edges.uvar(attrs.condition.start)
            edges.uvar(attrs.condition.end)
        edges.uvar(edge.length)
        edges.polyline(edge.inner, network.nodes[edge.a])
        previous = edge.a
    out += section(SECTION_EDGES, len(network.edges), edges.bytes())
    return out


def decode_roads(data: bytes) -> RoadNetwork:
    """Reference reader for ``roads.bin``; the inverse of :func:`encode_roads` (without the statistics)."""
    from .binary import iter_sections, read_header

    read_header(data)
    network = RoadNetwork()
    for kind, count, reader in iter_sections(data):
        if kind == SECTION_NODES:
            x = z = 0
            for _ in range(count):
                x += reader.svar()
                z += reader.svar()
                network.nodes.append((x, z))
        elif kind == SECTION_EDGES:
            a = 0
            for _ in range(count):
                a += reader.uvar()
                b = a + reader.uvar()
                flags = reader.u8()
                road_kind = reader.u8()
                forward = reader.u8()
                backward = reader.u8()
                condition = None
                if flags & CONDITIONAL:
                    condition = Condition(reader.u8(), reader.u8(), reader.uvar(), reader.uvar())
                length = reader.uvar()
                inner = reader.polyline(network.nodes[a])
                network.edges.append(Edge(a, b, Attributes(flags, road_kind, forward, backward, condition), length, inner))
    return network
