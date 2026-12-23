"""Reader for the LoD2 building models of the Bayerische Vermessungsverwaltung (port of ``starter/lod2.py``).

The CityGML tiles are read directly from the zip file (or from a directory with ``*.gml`` files). Like the prototype,
the reader works with regular expressions on the text instead of a full GML parser: the files are regular and this
is several times faster than a DOM.
"""

from __future__ import annotations

import hashlib
import re
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Polygon

from .geo import ORIGIN_LAT, ORIGIN_LON, METRES_PER_DEG_LAT, METRES_PER_DEG_LON

_TO_WGS84 = Transformer.from_crs(25832, 4326, always_xy=True)
_HOUSE_NUMBER = re.compile(r'(.*?)\s+(\d+\s*[a-zA-Z]?(?:[-/]\d+\s*[a-zA-Z]?)?)$')


@dataclass(frozen=True)
class Surface:
    """A boundary surface: kind ``R`` (roof), ``W`` (wall) or ``G`` (ground).

    ``points`` are the exterior ring without the closing point, as local ``(x, z, height above ground)`` metres.
    ``holes`` is the number of interior rings, which the builder ignores (22 in the whole data set).
    """

    kind: str
    points: list[tuple[float, float, float]]
    holes: int


@dataclass
class Lod2Building:
    """One ``bldg:Building`` with its surfaces, footprint and official attributes."""

    id: str
    function: str
    roof_type: str
    height: float
    surfaces: list[Surface]
    footprint: Polygon
    street: str
    number: str
    storeys: str
    #: Lowest corner of all surfaces in metres above NHN (DHHN2016); the ground height used by ``terrain.py``.
    ground: float = 0.0


@dataclass(frozen=True)
class GmlSource:
    """Name and SHA-256 of one CityGML file that was read."""

    name: str
    sha256: str


def iter_gml(path: str | Path) -> Iterator[tuple[str, bytes]]:
    """Yield ``(name, content)`` of all ``*.gml`` files in a zip or directory, sorted by name."""
    path = Path(path)
    if path.is_dir():
        for file in sorted(path.glob('*.gml')):
            yield file.name, file.read_bytes()
        return
    with zipfile.ZipFile(path) as archive:
        for name in sorted(n for n in archive.namelist() if n.endswith('.gml')):
            yield Path(name).name, archive.read(name)


def _attribute(text: str, name: str) -> str:
    """Value of the first element or generic attribute matching ``name`` (the prototype's ``a``)."""
    match = re.search(name + r'"?[^>]*>\s*(?:<gen:value>)?([^<]*)<', text)
    return match[1] if match else ''


def _local(xs: list[float], ys: list[float]) -> tuple[list[float], list[float]]:
    lon, lat = _TO_WGS84.transform(xs, ys)
    return (
        [(lo - ORIGIN_LON) * METRES_PER_DEG_LON for lo in lon],
        [(ORIGIN_LAT - la) * METRES_PER_DEG_LAT for la in lat],
    )


def parse_building(text: str) -> Lod2Building | None:
    """Parse the text of one ``<bldg:Building ...>`` element; ``None`` if it has no usable ground surface."""
    building_id = re.search(r'gml:id="([^"]+)"', text)
    if building_id is None:
        return None
    ground = float(_attribute(text, 'HoeheGrund') or 0)
    surfaces: list[Surface] = []
    lowest = float('inf')
    for kind, body in re.findall(r'<bldg:(Roof|Wall|Ground)Surface(.*?)</bldg:\1Surface>', text, re.S):
        for polygon in re.findall(r'<gml:Polygon.*?</gml:Polygon>', body, re.S):
            rings = re.findall(r'<gml:posList[^>]*>([^<]+)<', polygon)
            values = [float(v) for v in rings[0].split()]
            xs, zs = _local(values[0::3], values[1::3])
            lowest = min(lowest, *values[2::3])
            points = [(x, z, h - ground) for x, z, h in zip(xs, zs, values[2::3], strict=True)][:-1]
            surfaces.append(Surface(kind[0], points, len(rings) - 1))
    grounds = [Polygon([(x, z) for x, z, _ in s.points]) for s in surfaces if s.kind == 'G' and len(s.points) > 2]
    footprint = max(
        (g if g.is_valid else g.buffer(0) for g in grounds),
        key=lambda g: g.area,
        default=None,
    )
    if footprint is None or footprint.is_empty:
        return None
    match = _HOUSE_NUMBER.match(_attribute(text, '<xAL:ThoroughfareName').strip())
    street, number = (match[1], match[2].replace(' ', '')) if match else ('', '')
    return Lod2Building(
        id=building_id[1],
        function=_attribute(text, '<bldg:function'),
        roof_type=_attribute(text, '<bldg:roofType'),
        height=float(_attribute(text, '<bldg:measuredHeight') or 0),
        surfaces=surfaces,
        footprint=footprint,
        street=street,
        number=number,
        storeys=_attribute(text, '<bldg:storeysAboveGround'),
        ground=lowest,
    )


def read_lod2(path: str | Path) -> tuple[list[Lod2Building], list[GmlSource]]:
    """Read all buildings from the CityGML files; buildings that appear in several files are kept once."""
    buildings: list[Lod2Building] = []
    sources: list[GmlSource] = []
    seen: set[str] = set()
    for name, content in iter_gml(path):
        sources.append(GmlSource(name, hashlib.sha256(content).hexdigest()))
        text = content.decode('utf-8')
        for chunk in re.split(r'(?=<bldg:Building )', text)[1:]:
            chunk = chunk.split('</bldg:Building>')[0]
            head = re.search(r'gml:id="([^"]+)"', chunk)
            if head is None or head[1] in seen:
                continue
            seen.add(head[1])
            building = parse_building(chunk)
            if building is not None:
                buildings.append(building)
    return buildings, sources
