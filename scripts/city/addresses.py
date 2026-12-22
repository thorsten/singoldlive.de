"""Address index for the search, in two files by licence.

Official addresses of LoD2 buildings (xAL, CC BY 4.0) go to ``addresses-lod2.json``; addresses from OpenStreetMap
(ODbL), whether attached to a LoD2 model or to an OSM-only building, go to ``addresses-osm.json``. Each entry points to
its building by set, tile and position in the tile's building section. The tiles themselves carry no addresses.
"""

from __future__ import annotations

import json
import re
from typing import Any

from .geo import tile_of
from .scene import Building
from .tiles import Tile, TileContent

ADDRESS_FIELDS = ('street', 'number', 'x', 'z', 'set', 'i', 'j', 'index')
_NUMBER = re.compile(r'(\d*)(.*)')


def number_key(number: str) -> tuple[int, str]:
    """Sort key for house numbers: ``2`` before ``10`` before ``10a``."""
    match = _NUMBER.match(number)
    digits, rest = (match[1], match[2]) if match else ('', number)
    return (int(digits) if digits else -1, rest)


def collect(tiles: dict[Tile, TileContent]) -> dict[str, list[tuple[str, str, int, int, str, int, int, int]]]:
    """Address entries by address source (``lod2`` or ``osm``), sorted by street, number and building reference."""
    entries: dict[str, list[tuple[str, str, int, int, str, int, int, int]]] = {'lod2': [], 'osm': []}
    for tile, content in tiles.items():
        for set_name, buildings in (('lod2', content.lod2), ('osm', content.osm)):
            for index, b in enumerate(buildings):
                if b.street:
                    if tile_of(b.cx, b.cz) != tile:
                        raise ValueError('building stored in the wrong tile')
                    entries[b.address_source].append(
                        (b.street, b.number, b.cx, b.cz, set_name, tile[0], tile[1], index)
                    )
    for items in entries.values():
        items.sort(key=lambda e: (e[0], number_key(e[1]), e[1], e[4], e[5], e[6], e[7]))
    return entries


def encode(entries: list[tuple[str, str, int, int, str, int, int, int]], meta: dict[str, Any]) -> bytes:
    """JSON with a street list and one compact entry per line (``street`` is an index into ``streets``)."""
    streets = sorted({e[0] for e in entries})
    position = {s: k for k, s in enumerate(streets)}
    head = dict(meta)
    head['fields'] = list(ADDRESS_FIELDS)
    head['streets'] = streets
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    lines = [
        json.dumps([position[e[0]], *e[1:]], ensure_ascii=False, separators=(',', ':'))
        for e in entries
    ]
    text += ',\n "entries": [\n' + ',\n'.join(lines) + '\n ]\n}\n'
    return text.encode('utf-8')


def building_for(entry: list[Any], tiles: dict[Tile, TileContent]) -> Building:
    """Resolve an entry (as read from JSON) back to its building; used by the tests."""
    content = tiles[(entry[5], entry[6])]
    return (content.lod2 if entry[4] == 'lod2' else content.osm)[entry[7]]
