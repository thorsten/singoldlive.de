"""Shared fixtures.

Everything built by the ``synthetic_*`` helpers below is a hand-made example (selbst gebautes Beispiel), shaped like
the real files but not taken from them. The check values in ``test_check_values.py`` use the real raw data instead.
"""

from __future__ import annotations

import os
import zipfile
from collections.abc import Sequence
from pathlib import Path

import pytest
from pyproj import Transformer

from scripts.city.geo import METRES_PER_DEG_LAT, METRES_PER_DEG_LON, ORIGIN_LAT, ORIGIN_LON

REPO = Path(__file__).resolve().parents[3]
_TO_UTM = Transformer.from_crs(4326, 25832, always_xy=True)


def raw_dir() -> Path:
    """Directory with ``map.osm`` and ``schwabmuenchen-lod2.zip``: ``$CITY_RAW_DIR`` or ``data/raw``."""
    return Path(os.environ.get('CITY_RAW_DIR') or REPO / 'data' / 'raw').resolve()


def lonlat(x: float, z: float) -> tuple[float, float]:
    """Local metres back to WGS84 (inverse of :func:`scripts.city.geo.project`)."""
    return (ORIGIN_LON + x / METRES_PER_DEG_LON, ORIGIN_LAT - z / METRES_PER_DEG_LAT)


def utm(x: float, z: float) -> tuple[float, float]:
    """Local metres to UTM 32 (EPSG:25832), the CRS of the LoD2 files."""
    return _TO_UTM.transform(*lonlat(x, z))


# ---- synthetic OSM -----------------------------------------------------------------------------------------------
class SyntheticOsm:
    """Builder for a small OSM XML file (synthetic example)."""

    def __init__(self) -> None:
        self.nodes: list[str] = []
        self.ways: list[str] = []
        self.relations: list[str] = []
        self.next_id = 1

    def node(self, x: float, z: float, tags: dict[str, str] | None = None, stamp: str = '2020-01-01T00:00:00Z') -> str:
        node_id = str(self.next_id)
        self.next_id += 1
        lon, lat = lonlat(x, z)
        body = ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in (tags or {}).items())
        self.nodes.append(f'<node id="{node_id}" lat="{lat:.9f}" lon="{lon:.9f}" timestamp="{stamp}">{body}</node>')
        return node_id

    def way(self, points: Sequence[tuple[float, float]], tags: dict[str, str], closed: bool = False) -> str:
        refs = [self.node(x, z) for x, z in points]
        if closed:
            refs.append(refs[0])
        way_id = str(self.next_id)
        self.next_id += 1
        body = ''.join(f'<nd ref="{r}"/>' for r in refs) + ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
        self.ways.append(f'<way id="{way_id}" timestamp="2021-06-01T12:00:00Z">{body}</way>')
        return way_id

    def relation(self, members: Sequence[tuple[str, str, str]], tags: dict[str, str]) -> str:
        rel_id = str(self.next_id)
        self.next_id += 1
        body = ''.join(f'<member type="{t}" ref="{r}" role="{role}"/>' for t, r, role in members)
        body += ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
        self.relations.append(f'<relation id="{rel_id}">{body}</relation>')
        return rel_id

    def xml(self) -> str:
        return (
            '<?xml version="1.0" encoding="UTF-8"?>\n<osm version="0.6">\n'
            + '\n'.join(self.nodes + self.ways + self.relations)
            + '\n</osm>\n'
        )


def rectangle(x0: float, z0: float, x1: float, z1: float) -> list[tuple[float, float]]:
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


# ---- synthetic LoD2 ----------------------------------------------------------------------------------------------
def _pos_list(points: Sequence[tuple[float, float, float]]) -> str:
    coords = []
    for x, z, h in [*points, points[0]]:
        e, n = utm(x, z)
        coords.append(f'{e:.3f} {n:.3f} {h:.3f}')
    return ' '.join(coords)


def _surface(kind: str, points: Sequence[tuple[float, float, float]]) -> str:
    return (
        f'<bldg:boundedBy><bldg:{kind}Surface gml:id="s"><bldg:lod2MultiSurface><gml:MultiSurface srsDimension="3">'
        f'<gml:surfaceMember><gml:Polygon gml:id="p"><gml:exterior><gml:LinearRing>'
        f'<gml:posList>{_pos_list(points)}</gml:posList>'
        f'</gml:LinearRing></gml:exterior></gml:Polygon></gml:surfaceMember></gml:MultiSurface>'
        f'</bldg:lod2MultiSurface></bldg:{kind}Surface></bldg:boundedBy>\n'
    )


def synthetic_building(
    gml_id: str,
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    height: float,
    address: str = '',
    function: str = '31001_1000',
    roof_type: str = '1000',
    ground: float = 540.0,
) -> str:
    """A flat-roofed box as a ``bldg:Building`` element (synthetic example in the layout of the real files)."""
    corners = rectangle(x0, z0, x1, z1)
    parts = [
        f'<bldg:Building gml:id="{gml_id}">\n',
        f'<gen:stringAttribute name="HoeheGrund">\n<gen:value>{ground:.3f}</gen:value>\n</gen:stringAttribute>\n',
        f'<bldg:function>{function}</bldg:function>\n<bldg:roofType>{roof_type}</bldg:roofType>\n',
        f'<bldg:measuredHeight uom="urn:adv:uom:m">{height:.3f}</bldg:measuredHeight>\n',
        _surface('Ground', [(x, z, ground) for x, z in corners]),
        _surface('Roof', [(x, z, ground + height) for x, z in corners]),
    ]
    for k in range(4):
        (ax, az), (bx, bz) = corners[k], corners[(k + 1) % 4]
        parts.append(_surface('Wall', [(ax, az, ground), (bx, bz, ground), (bx, bz, ground + height), (ax, az, ground + height)]))
    if address:
        parts.append(
            '<bldg:address><Address><xalAddress><xAL:AddressDetails><xAL:Country><xAL:Locality Type="Town">'
            f'<xAL:Thoroughfare Type="Street"><xAL:ThoroughfareName>{address}</xAL:ThoroughfareName>'
            '</xAL:Thoroughfare></xAL:Locality></xAL:Country></xAL:AddressDetails></xalAddress></Address>'
            '</bldg:address>\n'
        )
    parts.append('</bldg:Building>\n')
    return ''.join(parts)


def gml_file(buildings: Sequence[str]) -> str:
    """Wrap building elements into a CityGML document (synthetic example)."""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n<core:CityModel>\n'
        + ''.join(f'<core:cityObjectMember>\n{b}</core:cityObjectMember>\n' for b in buildings)
        + '</core:CityModel>\n'
    )


def write_lod2_zip(path: Path, files: dict[str, str]) -> Path:
    with zipfile.ZipFile(path, 'w') as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return path


def synthetic_town(directory: Path) -> tuple[Path, Path]:
    """A tiny town around the origin, spread over two tiles (synthetic example). Returns OSM and LoD2 paths."""
    osm = SyntheticOsm()
    # LoD2 covers this OSM outline, so the OSM building is replaced and its address moves to the model.
    osm.way(rectangle(10, 10, 22, 20), {'building': 'house', 'addr:street': 'Hauptstraße', 'addr:housenumber': '1'}, True)
    # OSM-only building in tile (-1, 0): L-shaped, gets an estimated roof.
    osm.way([(-60, 10), (-40, 10), (-40, 18), (-52, 18), (-52, 26), (-60, 26)], {'building': 'house'}, True)
    osm.node(-50, 14, {'addr:street': 'Mühlweg', 'addr:housenumber': '3a'})
    osm.way([(-150, 50), (150, 50)], {'highway': 'residential', 'name': 'Hauptstraße'})
    osm.way(rectangle(-120, 100, 80, 160), {'landuse': 'forest'}, True)
    osm.way(rectangle(-30, -60, 30, -40), {'leisure': 'pitch', 'sport': 'soccer'}, True)
    osm.way([(300, -300), (300, 300)], {'railway': 'rail', 'usage': 'main'})
    osm.way(rectangle(305, -20, 312, 20), {'railway': 'platform'}, True)
    osm.way([(-200, 200), (100, 200)], {'waterway': 'river', 'name': 'Singold'})
    osm.node(5, 80, {'natural': 'tree'})
    osm.node(7, 90, {'amenity': 'charging_station'})
    osm.way(rectangle(60, 60, 66, 66), {'man_made': 'silo'}, True)
    osm_path = directory / 'map.osm'
    osm_path.write_text(osm.xml(), encoding='utf-8')
    gml_a = gml_file(
        [
            synthetic_building('DEBY_LOD2_1', 10, 10, 22, 20, 9.5, function='31001_1000'),
            synthetic_building('DEBY_LOD2_2', 30, 10, 45, 22, 12.0, address='Hauptstraße 5 b'),
        ]
    )
    gml_b = gml_file(
        [
            synthetic_building('DEBY_LOD2_2', 30, 10, 45, 22, 12.0, address='Hauptstraße 5 b'),
            synthetic_building('DEBY_LOD2_3', -30, 10, -20, 18, 6.0, address='Mühlweg 7'),
        ]
    )
    lod2_path = write_lod2_zip(directory / 'lod2.zip', {'630_5336.gml': gml_a, '630_5338.gml': gml_b})
    return osm_path, lod2_path


@pytest.fixture
def town(tmp_path: Path) -> tuple[Path, Path]:
    """Paths of the synthetic town (OSM, LoD2 zip)."""
    return synthetic_town(tmp_path)
