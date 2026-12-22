"""Places for signs in the city: supermarkets, schools, pools, sports halls and playgrounds from OpenStreetMap (ODbL).

They go to ``places-osm.json``, apart from the tiles, and the engine loads the file after the start. A place is a
tagged node or way with a name; a way stands at the mean of its nodes. Names are taken as mapped, nothing is added.
Playgrounds are the exception: each one is a place, and one without a name keeps an empty name (the engine writes the
kind on its sign), and playgrounds are neither merged nor dropped as grounds: every mapped one gets its sign.
Playgrounds without public access (``access=private`` or ``no``) are left out.
Grounds (a way without ``building``) next to a building of the same kind get no sign of their own, whatever their name:
a school and its schoolyard are one place.
"""

from __future__ import annotations

import json
from typing import Any

from .geo import Extent, quantize
from .osm import OsmData, Tags

PLACE_FIELDS = ('kind', 'name', 'x', 'z')
#: Kinds in the order of the file.
PLACE_KINDS = ('playground', 'pool', 'school', 'sports_hall', 'supermarket')
#: Two entries of the same kind and name closer than this (metres) are one place (a school mapped as two buildings).
MERGE_DISTANCE = 150.0

Place = tuple[str, str, int, int]


def place_kind(tags: Tags) -> str | None:
    """Kind of a place, or ``None`` when the element gets no sign."""
    leisure = tags.get('leisure', '')
    if leisure == 'playground':
        return None if tags.get('access') in ('private', 'no') else 'playground'
    if not tags.get('name'):
        return None
    swimming = 'swimming' in tags.get('sport', '').split(';')
    if tags.get('shop') == 'supermarket':
        return 'supermarket'
    if tags.get('amenity') == 'school':
        return 'school'
    if swimming and leisure in ('sports_centre', 'swimming_pool', 'water_park'):
        return 'pool'
    if leisure == 'sports_hall' or (leisure == 'sports_centre' and 'building' in tags):
        return 'sports_hall'
    return None


def collect(osm: OsmData, extent: Extent) -> list[Place]:
    """Places inside the extent as ``(kind, name, x, z)`` in decimetres, sorted by kind, name and position."""
    found: list[tuple[str, str, float, float]] = []
    grounds: list[tuple[str, str, float, float]] = []
    for node_id, tags in osm.node_tags.items():
        kind = place_kind(tags)
        if kind is not None:
            found.append((kind, tags.get('name', ''), *osm.nodes[node_id]))
    for way in osm.ways:
        kind = place_kind(way.tags)
        points = sorted(set(osm.way_points(way)))
        if kind is not None and points:
            item = (kind, way.tags.get('name', ''), sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
            (found if 'building' in way.tags or kind == 'playground' else grounds).append(item)

    def near(a: tuple[str, str, float, float], b: tuple[str, str, float, float]) -> bool:
        return ((a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2) ** 0.5 < MERGE_DISTANCE

    found += [g for g in grounds if not any(o[0] == g[0] and near(g, o) for o in found)]
    found.sort()
    groups: list[list[tuple[str, str, float, float]]] = []
    for item in found:
        for group in groups:
            same = group[0][:2] == item[:2] and item[0] != 'playground'
            if same and any(near(item, o) for o in group):
                group.append(item)
                break
        else:
            groups.append([item])
    places: list[Place] = []
    for group in groups:
        x = sum(item[2] for item in group) / len(group)
        z = sum(item[3] for item in group) / len(group)
        if extent.x0 <= x <= extent.x1 and extent.z0 <= z <= extent.z1:
            places.append((group[0][0], group[0][1], quantize(x), quantize(z)))
    places.sort()
    return places


def encode(places: list[Place], meta: dict[str, Any]) -> bytes:
    """JSON with one compact entry per line."""
    head = dict(meta)
    head['fields'] = list(PLACE_FIELDS)
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    lines = [json.dumps(list(place), ensure_ascii=False, separators=(',', ':')) for place in places]
    text += ',\n "entries": [\n' + ',\n'.join(lines) + '\n ]\n}\n'
    return text.encode('utf-8')
