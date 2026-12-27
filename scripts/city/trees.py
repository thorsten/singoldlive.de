"""Single trees (Einzelbäume) of the Bayerische Vermessungsverwaltung (CC BY 4.0): reader, crop and check report.

The open data come as one GeoPackage per lot (``126027_baeume.gpkg`` for Königsbrunn, which holds Schwabmünchen): a
table ``Baumstandorte`` with ``geom`` (point), ``dgmhoehe`` and ``baumhoehe``, ETRS89 / UTM 32 (EPSG:25832). A
GeoPackage is SQLite and a point is short WKB, so :func:`read_trees` needs only :mod:`sqlite3` of the standard
library. Checked against our DGM1 on 27.12.2026 (see the report): ``dgmhoehe`` is the ground at the tree in metres
above NHN, ``baumhoehe`` the height of the tree above that ground in metres (never below 5.5 m, the detection limit
named by the office).

Official trees go to their own tiles ``trees/x{i}z{j}.bin`` (set ``trees``, CC BY 4.0), never into the OSM tiles
(ODbL). Position and height are measured; the crown radius is estimated from the height (:func:`crown_radius`) and
narrowed where a house stands closer (``scene.py``). The ground height comes from our own terrain in the browser, so
no tree floats; ``dgmhoehe`` is only used for the check report.

Crop for the CI (the lot has 265 MB, GitHub takes 100 MB per file), from the repository root::

    python -m scripts.city.trees --crop data/raw/baeume/126027_baeume.gpkg data/raw/baeume/schwabmuenchen-baeume.gpkg
"""

from __future__ import annotations

import argparse
import math
import sqlite3
import struct
from dataclasses import dataclass
from pathlib import Path

from pyproj import Transformer

from .geo import EXTENT, METRES_PER_DEG_LAT, METRES_PER_DEG_LON, ORIGIN_LAT, ORIGIN_LON, Extent, project

_TO_WGS84 = Transformer.from_crs(25832, 4326, always_xy=True)
_TO_UTM = Transformer.from_crs(4326, 25832, always_xy=True)

TABLE = 'Baumstandorte'
SRS_ID = 25832
#: Margin of the crop around the extent in metres.
CROP_MARGIN = 100.0
#: The office detects trees from this height on (FAQ of the web map); lower values in the file would be an error.
MIN_HEIGHT = 5.5

#: Crown radius = CROWN_SHARE x height + CROWN_BASE, between CROWN_MIN and CROWN_MAX (metres). The office derives the
#: crown width of its web map from the height as well and names no formula; this is our estimate, see /methodik.
CROWN_SHARE = 0.2
CROWN_BASE = 0.8
CROWN_MIN = 1.5
CROWN_MAX = 6.0
#: The lowest crown bottom the engine draws, as a share of the height (``frontend/src/engine/trees.ts``): a house lower
#: than this cannot touch the crown.
CROWN_BOTTOM_SHARE = 0.3
#: Narrowest crown next to a house, in metres.
CROWN_NARROWEST = 0.6


@dataclass(frozen=True)
class OfficialTree:
    """One tree: number in the file, local metres, height above ground and ground height (metres above NHN)."""

    fid: int
    x: float
    z: float
    height: float
    ground: float


def parse_point(blob: bytes) -> tuple[float, float]:
    """Easting and northing of a GeoPackage point (``GP`` header, optional envelope, then WKB point)."""
    if blob[:2] != b'GP':
        raise ValueError('not a GeoPackage geometry')
    flags = blob[3]
    if flags & 0x10:
        raise ValueError('empty geometry')
    envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get((flags >> 1) & 0x07)
    if envelope is None:
        raise ValueError('bad envelope type')
    wkb = blob[8 + envelope :]
    order = '<' if wkb[0] == 1 else '>'
    kind = struct.unpack_from(order + 'I', wkb, 1)[0]
    if kind not in (1, 1001, 2001, 3001):
        raise ValueError(f'not a point (WKB type {kind})')
    east, north = struct.unpack_from(order + 'dd', wkb, 5)
    return east, north


def to_local(east: float, north: float) -> tuple[float, float]:
    """UTM 32 to local ``(x, z)`` metres, like LoD2 and DGM1: first to WGS84 with pyproj, then the local projection."""
    lon, lat = _TO_WGS84.transform(east, north)
    return project(lon, lat)


def utm_box(extent: Extent, margin: float = 0.0) -> tuple[float, float, float, float]:
    """``(east0, north0, east1, north1)`` around the extent plus margin; the local grid is slightly turned against UTM,
    so the box takes all four corners."""
    corners = [(x, z) for x in (extent.x0 - margin, extent.x1 + margin) for z in (extent.z0 - margin, extent.z1 + margin)]
    utm = [_TO_UTM.transform(ORIGIN_LON + x / METRES_PER_DEG_LON, ORIGIN_LAT - z / METRES_PER_DEG_LAT) for x, z in corners]
    return min(e for e, _ in utm), min(n for _, n in utm), max(e for e, _ in utm), max(n for _, n in utm)


def _rows(connection: sqlite3.Connection, box: tuple[float, float, float, float]) -> list[tuple[int, bytes, float, float]]:
    """Rows in the box; with the spatial index of the lot only its candidates, otherwise (crop) every row."""
    indexed = connection.execute("SELECT 1 FROM sqlite_master WHERE name = 'rtree_Baumstandorte_geom'").fetchone()
    if indexed is not None:
        query = (
            f'SELECT t.fid, t.geom, t.dgmhoehe, t.baumhoehe FROM "{TABLE}" t JOIN rtree_Baumstandorte_geom r ON r.id = t.fid '
            'WHERE r.maxx >= ? AND r.minx <= ? AND r.maxy >= ? AND r.miny <= ? ORDER BY t.fid'
        )
        return connection.execute(query, (box[0], box[2], box[1], box[3])).fetchall()
    return connection.execute(f'SELECT fid, geom, dgmhoehe, baumhoehe FROM "{TABLE}" ORDER BY fid').fetchall()


def _open(path: Path) -> sqlite3.Connection:
    # immutable: the file is not changed while read; SQLite then writes no -shm or -wal file next to it (the lot is in WAL mode)
    connection = sqlite3.connect(f'file:{path}?mode=ro&immutable=1', uri=True)
    srs = connection.execute('SELECT srs_id FROM gpkg_geometry_columns WHERE table_name = ?', (TABLE,)).fetchone()
    if srs is None or srs[0] != SRS_ID:
        connection.close()
        raise ValueError(f'{path.name}: table {TABLE} in EPSG:{SRS_ID} expected')
    return connection


def read_trees(path: Path, extent: Extent = EXTENT, margin: float = 0.0) -> list[OfficialTree]:
    """All trees in the extent plus margin, sorted by their number in the file."""
    connection = _open(path)
    try:
        rows = _rows(connection, utm_box(extent, margin))
    finally:
        connection.close()
    trees = []
    for fid, blob, ground, height in rows:
        x, z = to_local(*parse_point(blob))
        if extent.x0 - margin <= x <= extent.x1 + margin and extent.z0 - margin <= z <= extent.z1 + margin:
            trees.append(OfficialTree(int(fid), x, z, float(height), float(ground)))
    return trees


def crown_radius(height: float) -> float:
    """Estimated crown radius in metres for a tree of this height (metres); see :data:`CROWN_SHARE`."""
    return min(CROWN_MAX, max(CROWN_MIN, CROWN_SHARE * height + CROWN_BASE))


#: Tables of a minimal GeoPackage (OGC 12-128r18): spatial reference systems, contents, geometry columns.
_GPKG_TABLES = (
    'CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER NOT NULL PRIMARY KEY, organization TEXT '
    'NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT)',
    "CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, "
    "description TEXT DEFAULT '', last_change DATETIME NOT NULL, min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, "
    'srs_id INTEGER)',
    'CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT '
    'NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL, PRIMARY KEY (table_name, column_name))',
    f'CREATE TABLE "{TABLE}" (fid INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, geom POINT, dgmhoehe REAL, baumhoehe REAL)',
)


def point_blob(east: float, north: float) -> bytes:
    """GeoPackage point without envelope, little-endian, EPSG:25832 (the layout of the lot)."""
    return b'GP\x00\x01' + struct.pack('<i', SRS_ID) + b'\x01' + struct.pack('<Idd', 1, east, north)


def write_geopackage(path: Path, rows: list[tuple[int, bytes, float, float]], last_change: str) -> None:
    """A small GeoPackage with the table of the lot and the given rows (fid, geom, dgmhoehe, baumhoehe)."""
    if path.exists():
        path.unlink()
    connection = sqlite3.connect(path)
    try:
        connection.execute('PRAGMA application_id = 1196444487')  # "GPKG"
        connection.execute('PRAGMA user_version = 10400')
        for statement in _GPKG_TABLES:
            connection.execute(statement)
        definition = 'urn:ogc:def:crs:EPSG::25832'
        connection.execute(
            'INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?, ?, ?, ?)',
            ('ETRS89 / UTM zone 32N', SRS_ID, 'EPSG', SRS_ID, definition, 'Ausschnitt für Schwabmünchen'),
        )
        points = [parse_point(blob) for _, blob, _, _ in rows]
        box = (
            (min(e for e, _ in points), min(n for _, n in points), max(e for e, _ in points), max(n for _, n in points))
            if points
            else (None, None, None, None)
        )
        connection.execute(
            'INSERT INTO gpkg_contents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            (TABLE, 'features', TABLE, 'Einzelbäume, Ausschnitt', last_change, *box, SRS_ID),
        )
        connection.execute('INSERT INTO gpkg_geometry_columns VALUES (?, ?, ?, ?, 0, 0)', (TABLE, 'geom', 'POINT', SRS_ID))
        connection.executemany(f'INSERT INTO "{TABLE}" VALUES (?, ?, ?, ?)', rows)
        connection.commit()
        connection.execute('VACUUM')
    finally:
        connection.close()


def crop(source: Path, target: Path, extent: Extent = EXTENT, margin: float = CROP_MARGIN) -> int:
    """Copy the trees in the extent plus margin into a small GeoPackage; returns their number."""
    connection = _open(source)
    try:
        rows = _rows(connection, utm_box(extent, margin))
        changed = connection.execute('SELECT last_change FROM gpkg_contents WHERE table_name = ?', (TABLE,)).fetchone()
    finally:
        connection.close()
    kept = []
    for fid, blob, ground, height in rows:
        x, z = to_local(*parse_point(blob))
        if extent.x0 - margin <= x <= extent.x1 + margin and extent.z0 - margin <= z <= extent.z1 + margin:
            kept.append((int(fid), bytes(blob), float(ground), float(height)))
    target.parent.mkdir(parents=True, exist_ok=True)
    write_geopackage(target, kept, changed[0] if changed else '')
    return len(kept)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Crop the single trees of the Bayerische Vermessungsverwaltung to the town.')
    parser.add_argument('--crop', nargs=2, type=Path, metavar=('SOURCE', 'TARGET'), required=True, help='lot and small copy')
    args = parser.parse_args(argv)
    source, target = args.crop
    if not source.is_file():
        parser.error(f'input not found: {source}')
    count = crop(source, target)
    print(f'{count} trees ({EXTENT} plus {CROP_MARGIN:g} m) → {target} ({math.ceil(target.stat().st_size / 1024)} kB)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
