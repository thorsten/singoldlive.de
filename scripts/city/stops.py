"""Bus stops from OpenStreetMap (ODbL) for the signs in the city: position, name, shelter and bench.

They go to ``stops-osm.json``, apart from the lines of the timetable (``stops-avv.json``, see ``gtfs.py``); the browser
joins both by the stop number. One stop is one sign, not one per side of the street: platforms (and stop positions)
with the same stop number (the third part of ``ref:IFOPT``, e.g. ``de:09772:7203``) belong together. Elements without
a number join the stop with the same name nearby, so "Schulzentrum (A)" to "(K)" are one stop. The name of a stop is
the most frequent name of its elements, without "Schwabmünchen " in front ("Osram sss" is outvoted by "Osram").

The sign stands at the mean of the platforms; stop positions only count when a stop has no platform. A platform far
away from the others (``OUTLIER_DISTANCE``) is left out of the mean and listed in the check report, unless the
timetable has a stop point with the same number at the same place (``busreport.confirm``). Shelter, bench and
wheelchair access come from the platforms as mapped; wheelchair access only when all platforms say the same.
Lines mapped in OSM (route relations, ``route_ref``) are outdated and only kept for the check report, never shown.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass, field
from statistics import median
from typing import Any

from .geo import Extent, quantize
from .osm import OsmData, Tags

STOP_FIELDS = ('id', 'name', 'x', 'z', 'shelter', 'bench', 'wheelchair')
#: Prefixes of the town in OSM names, dropped for the sign. Other towns (Hiltenfingen) keep their name.
NAME_PREFIXES = ('Schwabmünchen, ', 'Schwabmünchen ')
#: Letter of a platform in the name, as in "Schulzentrum (A)"
_PLATFORM_LETTER = re.compile(r'\s*\([A-Z]\)$')
#: An element without a stop number joins a stop of the same name if it lies this close (metres) to one of its parts
JOIN_DISTANCE = 400.0
#: A platform this far (metres) from the median of its stop's platforms stays out of the mean
OUTLIER_DISTANCE = 150.0
#: Stops without any line in the timetable get no sign until the operator confirms them here (stop ids)
CONFIRMED_WITHOUT_LINES: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Element:
    """A platform or stop position: OSM type and id, short name, stop number (or ``''``), position, tags."""

    osm: str
    name: str
    number: str
    x: float
    z: float
    platform: bool
    tags: Tags = field(compare=False, hash=False)


@dataclass
class Stop:
    """One sign: id (stop number or ``name:<name>``), name, position in metres and what OSM says about it."""

    id: str
    name: str
    x: float
    z: float
    shelter: str | None
    bench: str | None
    wheelchair: str | None
    elements: list[Element]
    #: Platforms left out of the mean (too far from the others)
    outliers: list[Element]
    #: Lines as mapped in OSM, for the check report only
    osm_lines: list[str]
    #: Far platforms whose position the timetable confirms (busreport.confirm): back in the mean
    confirmed: list[Element] = field(default_factory=list)


@dataclass
class OsmStops:
    """Stops inside the extent, plus what was left out (for the check report)."""

    stops: list[Stop]
    unnamed: list[Element]


def short_name(name: str) -> str:
    """Name for the sign: without the town in front and without the platform letter."""
    for prefix in NAME_PREFIXES:
        if name.startswith(prefix):
            name = name[len(prefix) :]
            break
    return _PLATFORM_LETTER.sub('', name).strip()


def stop_number(ifopt: str) -> str:
    """Stop number from ``ref:IFOPT`` (first value, first three parts): ``de:09772:7203:0:A`` gives ``de:09772:7203``."""
    first = ifopt.split(';')[0].strip()
    parts = first.split(':')
    return ':'.join(parts[:3]) if len(parts) >= 3 else ''


def is_bus_element(tags: Tags) -> bool:
    """Bus platform or stop position (not a railway platform)."""
    if tags.get('railway') or tags.get('train') == 'yes':
        return False
    transport = tags.get('public_transport')
    return transport in ('platform', 'stop_position') or tags.get('highway') in ('bus_stop', 'platform')


def _is_platform(tags: Tags) -> bool:
    return tags.get('public_transport') == 'platform' or tags.get('highway') in ('bus_stop', 'platform')


def collect_elements(osm: OsmData) -> list[Element]:
    """All bus platforms and stop positions, nodes and ways (a way at the mean of its distinct nodes), in file order."""
    found: list[Element] = []

    def add(kind: str, ident: str, tags: Tags, x: float, z: float) -> None:
        found.append(
            Element(
                f'{kind}/{ident}',
                short_name(tags.get('name', '')),
                stop_number(tags.get('ref:IFOPT', '')),
                x,
                z,
                _is_platform(tags),
                tags,
            )
        )

    for node_id, tags in osm.node_tags.items():
        if is_bus_element(tags):
            add('node', node_id, tags, *osm.nodes[node_id])
    for way in osm.ways:
        points = sorted(set(osm.way_points(way)))
        if is_bus_element(way.tags) and points:
            add('way', way.id, way.tags, sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
    return found


def _distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5


def group_elements(elements: list[Element]) -> dict[str, list[Element]]:
    """Elements by stop: stop number first, then by name and distance; unnamed elements are not grouped."""
    groups: dict[str, list[Element]] = {}
    for element in elements:
        if element.name and element.number:
            groups.setdefault(element.number, []).append(element)
    for element in elements:
        if not element.name or element.number:
            continue
        near = [
            key
            for key, members in sorted(groups.items())
            if any(m.name == element.name and _distance((m.x, m.z), (element.x, element.z)) <= JOIN_DISTANCE for m in members)
        ]
        groups.setdefault(near[0] if near else f'name:{element.name}', []).append(element)
    return groups


def _common(values: list[str]) -> str:
    """Most frequent value; ties go to the shorter, then the alphabetically first one."""
    counts = Counter(values)
    return min(counts, key=lambda v: (-counts[v], len(v), v))


def _amenity(platforms: list[Element], key: str) -> str | None:
    """``yes`` (every platform), ``some`` (at least one), ``no`` (every platform says no) or ``None`` (not mapped)."""
    values = [p.tags.get(key) for p in platforms]
    if values and all(v == 'yes' for v in values):
        return 'yes'
    if 'yes' in values:
        return 'some'
    return 'no' if values and all(v == 'no' for v in values) else None


def _wheelchair(platforms: list[Element]) -> str | None:
    """Wheelchair access only if every platform is mapped and all agree."""
    values = {p.tags.get('wheelchair') for p in platforms}
    if len(values) == 1:
        value = values.pop()
        return value if value in ('yes', 'limited', 'no') else None
    return None


def _position(elements: list[Element]) -> tuple[float, float, list[Element]]:
    """Mean of the platforms without the far ones; stop positions only without platforms. Returns x, z, outliers."""
    platforms = [e for e in elements if e.platform] or elements
    centre = (median(p.x for p in platforms), median(p.z for p in platforms))
    kept = [p for p in platforms if _distance((p.x, p.z), centre) <= OUTLIER_DISTANCE] or platforms
    outliers = [p for p in platforms if p not in kept]
    return sum(p.x for p in kept) / len(kept), sum(p.z for p in kept) / len(kept), outliers


def osm_lines(osm: OsmData, elements: list[Element]) -> list[str]:
    """Lines mapped in OSM at these elements: refs of bus route relations and ``route_ref`` tags."""
    ids = {e.osm for e in elements}
    refs: set[str] = set()
    for relation in osm.relations:
        if relation.tags.get('route') != 'bus':
            continue
        if any(f'{m.type}/{m.ref}' in ids for m in relation.members):
            ref = relation.tags.get('ref') or relation.tags.get('name', '?')
            refs.add(ref if not relation.tags.get('name', '').startswith('Rufbus') else f'Rufbus {ref}')
    for element in elements:
        refs.update(r.strip() for r in element.tags.get('route_ref', '').split(';') if r.strip())
    return sorted(refs, key=line_key)


def line_key(ref: str) -> tuple[int, str]:
    """Sort key for line numbers: numbers first and by value, then everything else."""
    digits = re.match(r'\d+', ref)
    return (int(digits[0]), ref) if digits else (1 << 30, ref)


def collect(osm: OsmData, extent: Extent) -> OsmStops:
    """Named stops inside the extent, sorted by name and id; unnamed elements are left out and reported."""
    elements = collect_elements(osm)
    unnamed = [e for e in elements if not e.name and extent.x0 <= e.x <= extent.x1 and extent.z0 <= e.z <= extent.z1]
    stops: list[Stop] = []
    for key, members in group_elements(elements).items():
        x, z, outliers = _position(members)
        if not (extent.x0 <= x <= extent.x1 and extent.z0 <= z <= extent.z1):
            continue
        platforms = [m for m in members if m.platform]
        stops.append(
            Stop(
                id=key,
                name=_common([m.name for m in members]),
                x=x,
                z=z,
                shelter=_amenity(platforms, 'shelter'),
                bench=_amenity(platforms, 'bench'),
                wheelchair=_wheelchair(platforms) if platforms else None,
                elements=members,
                outliers=outliers,
                osm_lines=osm_lines(osm, members),
            )
        )
    stops.sort(key=lambda s: (s.name, s.id))
    return OsmStops(stops, unnamed)


def encode(stops: list[Stop], meta: dict[str, Any]) -> bytes:
    """JSON with one compact entry per line: id, name, x and z in decimetres, shelter, bench, wheelchair."""
    head = dict(meta)
    head['fields'] = list(STOP_FIELDS)
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    lines = [
        json.dumps([s.id, s.name, quantize(s.x), quantize(s.z), s.shelter, s.bench, s.wheelchair], ensure_ascii=False, separators=(',', ':'))
        for s in stops
    ]
    text += ',\n "entries": [\n' + ',\n'.join(lines) + '\n ]\n}\n'
    return text.encode('utf-8')
