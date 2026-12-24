"""Places with opening hours for the filter "Orte": shops, cafés, practices, post boxes, toilets, defibrillators …

They go to ``pois-osm.json`` (OpenStreetMap, ODbL), apart from the tiles; the browser loads the file for the filter.
An element gets an entry when its tags match the kind table below (first match wins). Offices, crafts, car dealers
and workshops, funeral directors and estate agents never get one. Everything else with a name or opening hours that
is not in the table is left out and listed in the check report (``report``) instead of guessed.

Values are copied as mapped. ``operator``, ``email`` and ``contact:email`` are never copied (an operator may name a
person), and neither is any ``disused:*`` value: an element with only ``disused:*`` keys is closed and left out.

A node stands at its coordinate, a way at the mean of its points, a relation at the mean of the points of its outer
ways. A node inside a building way (or building relation) that is itself an entry of the same name and group is one
place: the entry keeps the node's position, id and tags and fills missing tags from the building.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from .geo import Extent, quantize
from .osm import OsmData, Tags
from .places import MERGE_DISTANCE, Place

POI_FIELDS = (
    'id',
    'kind',
    'detail',
    'name',
    'x',
    'z',
    'address',
    'hours',
    'check',
    'wheelchair',
    'phone',
    'website',
    'indoor',
    'place',
    'note',
)

#: Keys that make an element a candidate for the file (or for the report when it is not in the table).
POI_KEYS = ('amenity', 'craft', 'emergency', 'healthcare', 'leisure', 'office', 'shop', 'tourism')

#: Groups in the order of the report, with their German names.
GROUP_NAMES = {
    'food': 'Essen und Trinken',
    'shopping': 'Einkaufen',
    'health': 'Gesundheit',
    'everyday': 'Alltag',
    'emergency': 'Notfall',
}
#: Groups whose entries are kept without a name (``name`` is then ``""``).
UNNAMED_GROUPS = ('everyday', 'emergency')

Rule = tuple[str, Callable[[Tags], bool]]


def _is(key: str, *values: str) -> Callable[[Tags], bool]:
    return lambda tags: tags.get(key) in values


def _any(*tests: Callable[[Tags], bool]) -> Callable[[Tags], bool]:
    return lambda tags: any(test(tags) for test in tests)


def _glass(tags: Tags) -> bool:
    return tags.get('amenity') == 'recycling' and 'yes' in (tags.get('recycling:glass_bottles'), tags.get('recycling:glass'))


#: Kind table: ``(group, kind, test)`` in order, the first match wins. ``shop`` (any other shop) comes after the
#: exclusions, see ``poi_kind``.
KIND_TABLE: tuple[tuple[str, str, Callable[[Tags], bool]], ...] = (
    ('food', 'restaurant', _is('amenity', 'restaurant')),
    ('food', 'cafe', _is('amenity', 'cafe')),
    ('food', 'bakery', _is('shop', 'bakery')),
    ('food', 'fast_food', _is('amenity', 'fast_food')),
    ('food', 'ice_cream', _any(_is('amenity', 'ice_cream'), _is('shop', 'ice_cream'))),
    ('food', 'bar', _is('amenity', 'bar')),
    ('food', 'biergarten', _is('amenity', 'biergarten')),
    ('food', 'butcher', _is('shop', 'butcher')),
    ('shopping', 'supermarket', _is('shop', 'supermarket')),
    ('shopping', 'chemist', _is('shop', 'chemist')),
    ('shopping', 'books', _is('shop', 'books')),
    ('shopping', 'florist', _is('shop', 'florist')),
    ('shopping', 'clothes', _is('shop', 'clothes')),
    ('shopping', 'doityourself', _is('shop', 'doityourself')),
    ('health', 'pharmacy', _any(_is('amenity', 'pharmacy'), _is('healthcare', 'pharmacy'))),
    ('health', 'doctors', _any(_is('amenity', 'doctors'), _is('healthcare', 'doctor'))),
    ('health', 'dentist', _any(_is('amenity', 'dentist'), _is('healthcare', 'dentist'))),
    ('health', 'physiotherapist', _is('healthcare', 'physiotherapist')),
    ('everyday', 'bank', _is('amenity', 'bank')),
    ('everyday', 'atm', _is('amenity', 'atm')),
    ('everyday', 'post_office', _is('amenity', 'post_office')),
    ('everyday', 'post_box', _is('amenity', 'post_box')),
    ('everyday', 'parcel_locker', _is('amenity', 'parcel_locker')),
    ('everyday', 'glass_container', _glass),
    ('everyday', 'toilets', _is('amenity', 'toilets')),
    ('everyday', 'library', _is('amenity', 'library')),
    ('everyday', 'fuel', _is('amenity', 'fuel')),
    ('emergency', 'defibrillator', _is('emergency', 'defibrillator')),
    ('emergency', 'hospital', _any(_is('amenity', 'hospital'), _is('healthcare', 'hospital'))),
)

#: Kinds and their groups; a pharmacy is in health and in emergency.
GROUPS: dict[str, tuple[str, ...]] = {kind: (group,) for group, kind, _test in KIND_TABLE} | {
    'shop': ('shopping',),
    'pharmacy': ('health', 'emergency'),
}

#: Never on the map, whatever else is tagged (unless a kind of the table matches first): reason for the report, test.
EXCLUDED: tuple[Rule, ...] = (
    ('Büro (office=*)', lambda tags: 'office' in tags),
    ('Handwerk (craft=*)', lambda tags: 'craft' in tags),
    ('Autohaus oder Werkstatt (shop=car, car_repair, motorcycle, tyres)', _is('shop', 'car', 'car_repair', 'motorcycle', 'tyres')),
    ('Bestattung (shop=funeral_directors)', _is('shop', 'funeral_directors')),
    ('Büro (shop=estate_agent)', _is('shop', 'estate_agent')),
    ('Handwerk (shop=glaziery)', _is('shop', 'glaziery')),
    ('kein Geschäft (shop=no)', _is('shop', 'no')),
    ('Kanzlei (amenity=lawyer, notary, tax_advisor)', _is('amenity', 'lawyer', 'notary', 'tax_advisor')),
)

#: Report reasons for left-out elements.
NO_NAME = 'ohne Namen'
DISUSED = 'geschlossen (nur disused:*)'
OUTSIDE = 'außerhalb des Ausschnitts'
UNLISTED = 'nicht in der Tabelle'
NO_POSITION = 'ohne Lage (keine Punkte im Auszug)'

Row = tuple[str, str, str | None, str, int, int, str | None, str | None, str | None, str | None, str | None, str | None, int, int | None, str | None]


@dataclass(frozen=True)
class Omitted:
    """An element left out: OSM id (``n…``, ``w…``, ``r…``), name as mapped and reason."""

    id: str
    name: str
    reason: str


@dataclass(frozen=True)
class Merge:
    """A node and the building it lies in, written as one entry."""

    node: str
    building: str
    name: str
    kind: str


@dataclass
class Pois:
    """Result of ``collect``: rows of the file and what the report needs."""

    entries: list[Row] = field(default_factory=list)
    omitted: list[Omitted] = field(default_factory=list)
    merges: list[Merge] = field(default_factory=list)
    #: ``key=value`` of the main tag of every element listed as "nicht in der Tabelle", with counts.
    unlisted: Counter[str] = field(default_factory=Counter)


def poi_kind(tags: Tags) -> tuple[str, str | None] | None:
    """Kind and detail (the shop value for kind ``shop``), or ``None`` when no kind of the table matches."""
    for _group, kind, test in KIND_TABLE:
        if test(tags):
            return (kind, None)
    if excluded(tags) is None and tags.get('shop'):
        return ('shop', tags['shop'])
    return None


def excluded(tags: Tags) -> str | None:
    """Reason why the element is never on the map, or ``None``."""
    return next((reason for reason, test in EXCLUDED if test(tags)), None)


def is_disused(tags: Tags) -> bool:
    """Only ``disused:*`` keys and no active key of ``POI_KEYS``: the place is closed."""
    return any(k.startswith('disused:') for k in tags) and not any(k in tags for k in POI_KEYS)


def main_tag(tags: Tags) -> str:
    """``key=value`` of the first key of ``POI_KEYS`` in the order of the report (shop, amenity, healthcare …)."""
    for key in ('shop', 'amenity', 'healthcare', 'emergency', 'leisure', 'tourism', 'office', 'craft'):
        if key in tags:
            return f'{key}={tags[key]}'
    return ''


# ---- geometry ----------------------------------------------------------------------------------------------------
Point = tuple[float, float]


@dataclass(frozen=True)
class Building:
    """A building outline (way or multipolygon relation) for point-in-polygon tests."""

    id: str
    tags: Tags
    outer: list[list[Point]]
    inner: list[list[Point]]
    box: tuple[float, float, float, float]
    area: float


def _inside_ring(point: Point, ring: list[Point]) -> bool:
    x, z = point
    inside = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < ax + (z - az) * (bx - ax) / (bz - az):
            inside = not inside
    return inside


def _area(ring: list[Point]) -> float:
    return abs(sum(ax * bz - bx * az for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]))) / 2


def _contains(building: Building, point: Point) -> bool:
    x0, z0, x1, z1 = building.box
    if not (x0 <= point[0] <= x1 and z0 <= point[1] <= z1):
        return False
    return any(_inside_ring(point, r) for r in building.outer) and not any(_inside_ring(point, r) for r in building.inner)


def _closed_ring(osm: OsmData, refs: list[str]) -> list[Point] | None:
    if len(refs) < 4 or refs[0] != refs[-1] or any(r not in osm.nodes for r in refs):
        return None
    return [osm.nodes[r] for r in refs[:-1]]


def _building(element_id: str, tags: Tags, outer: list[list[Point]], inner: list[list[Point]]) -> Building | None:
    if not outer:
        return None
    xs = [p[0] for ring in outer for p in ring]
    zs = [p[1] for ring in outer for p in ring]
    area = sum(_area(r) for r in outer) - sum(_area(r) for r in inner)
    return Building(element_id, tags, outer, inner, (min(xs), min(zs), max(xs), max(zs)), area)


def buildings(osm: OsmData) -> list[Building]:
    """Closed building ways and building multipolygons (closed outer and inner ways), smallest first."""
    found: list[Building] = []
    ways = {w.id: w for w in osm.ways}
    for way in osm.ways:
        ring = _closed_ring(osm, way.refs) if 'building' in way.tags else None
        if ring is not None and (b := _building(f'w{way.id}', way.tags, [ring], [])) is not None:
            found.append(b)
    for relation in osm.relations:
        if 'building' not in relation.tags:
            continue
        rings: dict[str, list[list[Point]]] = {'outer': [], 'inner': []}
        for member in relation.members:
            way = ways.get(member.ref) if member.type == 'way' else None
            ring = _closed_ring(osm, way.refs) if way is not None else None
            if ring is not None:
                rings['inner' if member.role == 'inner' else 'outer'].append(ring)
        if (b := _building(f'r{relation.id}', relation.tags, rings['outer'], rings['inner'])) is not None:
            found.append(b)
    found.sort(key=lambda b: (b.area, b.id))
    return found


def _mean(points: list[Point]) -> Point | None:
    unique = sorted(set(points))
    if not unique:
        return None
    return (sum(p[0] for p in unique) / len(unique), sum(p[1] for p in unique) / len(unique))


# ---- fields ------------------------------------------------------------------------------------------------------
def _value(tags: Tags, key: str) -> str | None:
    value = tags.get(key, '').strip()
    return value or None


def _first(tags: Tags, *keys: str) -> str | None:
    for key in keys:
        value = (_value(tags, key) or '').split(';')[0].strip()
        if value:
            return value
    return None


def address(tags: Tags) -> str | None:
    """``"<addr:street> <addr:housenumber>"`` when both are mapped."""
    street, number = _value(tags, 'addr:street'), _value(tags, 'addr:housenumber')
    return f'{street} {number}' if street and number else None


def website(tags: Tags) -> str | None:
    """``website``, else ``contact:website``, only as an http(s) address."""
    value = _first(tags, 'website', 'contact:website')
    return value if value is not None and value.startswith(('http://', 'https://')) else None


def wheelchair(tags: Tags) -> str | None:
    value = tags.get('wheelchair')
    return value if value in ('yes', 'no', 'limited') else None


def note(kind: str, tags: Tags) -> str | None:
    """Where a defibrillator hangs: ``defibrillator:location`` (or its German variant ``…:de``), else ``description``."""
    if kind != 'defibrillator':
        return None
    return _value(tags, 'defibrillator:location') or _value(tags, 'defibrillator:location:de') or _value(tags, 'description')


def indoor(tags: Tags, building: bool, inside: bool) -> int:
    """1 inside a building or with ``indoor=yes`` / ``location=indoor``; an explicit ``indoor=no`` wins over the
    outline (a defibrillator on the outer wall)."""
    if tags.get('indoor') == 'no':
        return 0
    return int(building or inside or tags.get('indoor') == 'yes' or tags.get('location') == 'indoor')


def place_index(kind: str, name: str, x: int, z: int, signs: list[Place]) -> int | None:
    """Index of the sign (``places-osm.json``) of the same supermarket, so the browser shows one sign per place."""
    if kind != 'supermarket':
        return None
    limit = (MERGE_DISTANCE * 10) ** 2
    return next(
        (i for i, (k, n, px, pz) in enumerate(signs) if k == kind and n == name and (px - x) ** 2 + (pz - z) ** 2 <= limit),
        None,
    )


# ---- collect -----------------------------------------------------------------------------------------------------
@dataclass
class _Candidate:
    id: str
    tags: Tags
    kind: str
    detail: str | None
    point: Point
    building: bool


def _elements(osm: OsmData) -> list[tuple[str, Tags, Point | None, bool]]:
    """All tagged elements as ``(id, tags, position, is building)``."""
    ways = {w.id: w for w in osm.ways}
    found: list[tuple[str, Tags, Point | None, bool]] = []
    for node_id, tags in osm.node_tags.items():
        found.append((f'n{node_id}', tags, osm.nodes[node_id], False))
    for way in osm.ways:
        if way.tags:
            found.append((f'w{way.id}', way.tags, _mean(osm.way_points(way)), 'building' in way.tags))
    for relation in osm.relations:
        outer = [
            p
            for m in relation.members
            if m.type == 'way' and m.role in ('outer', '') and m.ref in ways
            for p in osm.way_points(ways[m.ref])
        ]
        found.append((f'r{relation.id}', relation.tags, _mean(outer), 'building' in relation.tags))
    return found


def collect(osm: OsmData, extent: Extent, signs: list[Place]) -> Pois:
    """Entries of ``pois-osm.json`` sorted by kind, name and position, with everything left out for the report.

    ``signs`` are the places of ``places-osm.json`` (``places.collect``) in the order of the file.
    """
    result = Pois()
    candidates: dict[str, _Candidate] = {}
    for element_id, tags, point, is_building in _elements(osm):
        name = tags.get('name', '')
        if is_disused(tags):
            result.omitted.append(Omitted(element_id, name, DISUSED))
            continue
        if not any(k in tags for k in POI_KEYS):
            continue
        found = poi_kind(tags)
        reason = excluded(tags) if found is None else None
        if found is None and reason is None and not (name or tags.get('opening_hours')):
            continue  # street furniture without name and hours (benches, parking, waste baskets …)
        if point is None:
            result.omitted.append(Omitted(element_id, name, NO_POSITION))
            continue
        if not (extent.x0 <= point[0] <= extent.x1 and extent.z0 <= point[1] <= extent.z1):
            result.omitted.append(Omitted(element_id, name, OUTSIDE))
            continue
        if reason is not None:
            result.omitted.append(Omitted(element_id, name, f'nie auf der Karte: {reason}'))
            continue
        if found is None:
            result.omitted.append(Omitted(element_id, name, UNLISTED))
            result.unlisted[main_tag(tags)] += 1
            continue
        kind, detail = found
        if not name and not any(g in UNNAMED_GROUPS for g in GROUPS[kind]):
            result.omitted.append(Omitted(element_id, name, NO_NAME))
            continue
        candidates[element_id] = _Candidate(element_id, tags, kind, detail, point, is_building)

    outlines = buildings(osm)
    merged: set[str] = set()
    rows: list[Row] = []
    for candidate in candidates.values():
        if candidate.id[0] != 'n':
            continue
        around = [b for b in outlines if _contains(b, candidate.point)]
        tags = candidate.tags
        for b in around:
            other = candidates.get(b.id)
            name = tags.get('name', '')
            if other is None or not name or other.tags.get('name') != name:
                continue
            if not set(GROUPS[other.kind]) & set(GROUPS[candidate.kind]):
                continue
            result.merges.append(Merge(candidate.id, b.id, name, candidate.kind))
            merged.add(b.id)
            tags = {**other.tags, **tags}
            break
        street = address(tags) or next((a for b in around if (a := address(b.tags))), None)
        rows.append(_row(candidate, tags, street, bool(around), signs))
    for candidate in candidates.values():
        if candidate.id[0] != 'n' and candidate.id not in merged:
            rows.append(_row(candidate, candidate.tags, address(candidate.tags), False, signs))
    rows.sort(key=lambda r: (r[1], r[3], r[4], r[5], r[0]))
    result.entries = rows
    result.omitted.sort(key=lambda o: (o.reason, o.id))
    result.merges.sort(key=lambda m: m.node)
    return result


def _row(candidate: _Candidate, tags: Tags, street: str | None, inside: bool, signs: list[Place]) -> Row:
    x, z = quantize(candidate.point[0]), quantize(candidate.point[1])
    name = tags.get('name', '')
    return (
        candidate.id,
        candidate.kind,
        candidate.detail,
        name,
        x,
        z,
        street,
        _value(tags, 'opening_hours'),
        _value(tags, 'check_date:opening_hours') or _value(tags, 'check_date'),
        wheelchair(tags),
        _first(tags, 'phone', 'contact:phone'),
        website(tags),
        indoor(tags, candidate.building, inside),
        place_index(candidate.kind, name, x, z, signs),
        note(candidate.kind, tags),
    )


def encode(pois: Pois, meta: dict[str, Any]) -> bytes:
    """JSON with one compact entry per line."""
    head = dict(meta)
    head['fields'] = list(POI_FIELDS)
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    lines = [json.dumps(list(row), ensure_ascii=False, separators=(',', ':')) for row in pois.entries]
    text += ',\n "entries": [\n' + ',\n'.join(lines) + '\n ]\n}\n'
    return text.encode('utf-8')


# ---- report ------------------------------------------------------------------------------------------------------
def _cell(text: str) -> str:
    return text.replace('|', '\\|').replace('\n', ' ') or '–'


def report(pois: Pois, data_date: str) -> str:
    """Check report (Prüfbericht, Markdown): counts per group and kind, merges, everything left out."""
    kinds = Counter(row[1] for row in pois.entries)
    lines = [
        '# Prüfbericht der Orte (pois-osm.json)',
        '',
        f'OpenStreetMap-Auszug vom {data_date or "unbekannten Datum"}. {len(pois.entries)} Einträge, '
        f'{len(pois.omitted)} ausgelassen, {len(pois.merges)} zusammengeführt.',
        '',
        '## Anzahl je Gruppe',
        '',
        'Apotheken zählen bei Gesundheit und bei Notfall.',
        '',
        '| Gruppe | Einträge |',
        '|---|---|',
    ]
    for group, label in GROUP_NAMES.items():
        count = sum(n for kind, n in kinds.items() if group in GROUPS[kind])
        lines.append(f'| {label} (`{group}`) | {count} |')
    lines += ['', '## Anzahl je Art', '', '| Art | Gruppe | Einträge |', '|---|---|---|']
    order = [kind for _g, kind, _t in KIND_TABLE] + ['shop']
    for kind in sorted(kinds, key=order.index):
        lines.append(f'| `{kind}` | {", ".join(GROUPS[kind])} | {kinds[kind]} |')
    details = Counter(row[2] for row in pois.entries if row[1] == 'shop')
    if details:
        lines += ['', 'Übrige Geschäfte (`shop`) nach `shop=*`: ' + ', '.join(f'{d} {n}' for d, n in sorted(details.items())) + '.']
    lines += ['', '## Zusammengeführt', '', 'Punkt im Gebäude mit demselben Namen und derselben Gruppe: ein Eintrag.', '']
    lines += [f'- `{m.node}` mit `{m.building}`: {m.name} (`{m.kind}`)' for m in pois.merges] or ['- keine']
    lines += ['', '## Ausgelassen', '', '| OSM | Name | Grund |', '|---|---|---|']
    lines += [f'| `{o.id}` | {_cell(o.name)} | {o.reason} |' for o in pois.omitted]
    lines += ['', '## Nicht in der Tabelle', '', 'Mit Namen oder Öffnungszeiten, aber ohne Art in der Tabelle; nicht geraten.', '']
    lines += [f'- `{tag}`: {n}' for tag, n in sorted(pois.unlisted.items())] or ['- keine']
    return '\n'.join(lines)
