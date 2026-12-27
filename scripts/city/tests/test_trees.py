"""Official single trees: reader, conversion, crop, the rules in the scene and the tiles.

The GeoPackage here is a hand-made example (selbst gebautes Beispiel) in the layout of the lot ``126027_baeume.gpkg``
(table ``Baumstandorte`` with ``geom``, ``dgmhoehe``, ``baumhoehe``, EPSG:25832, points without envelope); it is
written with plain SQL so that the reader is not tested against our own writer alone.
"""

from __future__ import annotations

import sqlite3
import struct
from pathlib import Path

import pytest

from scripts.city import build
from scripts.city.binary import read_header
from scripts.city.geo import Extent
from scripts.city.lod2 import read_lod2
from scripts.city.osm import read_osm
from scripts.city.scene import build_scene
from scripts.city.tiles import decode_tile, encode_trees
from scripts.city.trees import (
    CROWN_MAX,
    CROWN_MIN,
    OfficialTree,
    crop,
    crown_radius,
    parse_point,
    point_blob,
    read_trees,
    to_local,
)

from .conftest import utm

#: Local origin (48.1785 N, 10.7625 E) in UTM 32, EPSG:25832 (pyproj 3.8, PROJ; same values in QGIS)
ORIGIN_UTM = (631018.133, 5337642.036)

#: Synthetic trees ``(fid, x, z, height)`` around the synthetic town of conftest.py (houses at x 10–22 / z 10–20,
#: 9.5 m; x 30–45 / z 10–22, 12 m; x −30 to −20 / z 10–18, 6 m; forest x −120 to 80 / z 100–160; OSM tree at 5, 80)
TREES = [
    (1, 16.0, 15.0, 12.0),  # inside the first house: left out
    (2, 47.0, 16.0, 20.0),  # 2 m east of the 12 m house: crown narrowed to 2 m
    (3, -18.0, 14.0, 25.0),  # 2 m east of the 6 m house: crown starts higher, stays wide
    (4, 5.0, 83.0, 10.0),  # 3 m from the OSM tree: replaces it
    (5, 0.0, 130.0, 18.0),  # in the forest: nothing drawn there any more
    (6, 0.02, 130.01, 15.0),  # same decimetre as 5: one tree, the higher one
    (7, 5000.0, 0.0, 30.0),  # far outside
]


def _blob_with_envelope(east: float, north: float) -> bytes:
    """Point with an xy envelope (flags 0b011): the lot has none, other GeoPackages do."""
    return b'GP\x00\x03' + struct.pack('<i', 25832) + struct.pack('<4d', east, east, north, north) + b'\x01' + struct.pack('<Idd', 1, east, north)


def write_synthetic_gpkg(path: Path, trees: list[tuple[int, float, float, float]]) -> Path:
    """Hand-made GeoPackage with a spatial index like the lot (selbst gebautes Beispiel)."""
    connection = sqlite3.connect(path)
    connection.executescript(
        """
        CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT, srs_id INTEGER PRIMARY KEY, organization TEXT,
            organization_coordsys_id INTEGER, definition TEXT, description TEXT);
        CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT, identifier TEXT, description TEXT,
            last_change DATETIME, min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER);
        CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, geometry_type_name TEXT, srs_id INTEGER,
            z TINYINT, m TINYINT);
        CREATE TABLE "Baumstandorte" ("fid" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, "geom" POINT, "dgmhoehe" REAL,
            "baumhoehe" REAL);
        CREATE VIRTUAL TABLE "rtree_Baumstandorte_geom" USING rtree(id, minx, maxx, miny, maxy);
        INSERT INTO gpkg_geometry_columns VALUES ('Baumstandorte', 'geom', 'POINT', 25832, 0, 0);
        INSERT INTO gpkg_contents VALUES ('Baumstandorte', 'features', 'Baumstandorte', '', '2026-11-23T13:45:47.762Z',
            0, 0, 0, 0, 25832);
        """
    )
    for fid, x, z, height in trees:
        east, north = utm(x, z)
        blob = _blob_with_envelope(east, north) if fid == 2 else point_blob(east, north)
        connection.execute('INSERT INTO "Baumstandorte" VALUES (?, ?, ?, ?)', (fid, blob, 540.0 + fid / 10, height))
        connection.execute('INSERT INTO rtree_Baumstandorte_geom VALUES (?, ?, ?, ?, ?)', (fid, east, east, north, north))
    connection.commit()
    connection.close()
    return path


@pytest.fixture
def gpkg(tmp_path: Path) -> Path:
    return write_synthetic_gpkg(tmp_path / 'baeume.gpkg', TREES)


def test_conversion_at_a_known_point() -> None:
    x, z = to_local(*ORIGIN_UTM)
    assert abs(x) < 0.01 and abs(z) < 0.01
    # 100 m further north in UTM is about 100 m in −z (UTM scale and the simple local projection differ by under 1 %);
    # the grids are turned against each other by under 2 degrees
    x, z = to_local(ORIGIN_UTM[0], ORIGIN_UTM[1] + 100)
    assert z == pytest.approx(-100, abs=1) and abs(x) < 3.5


def test_parse_point_with_and_without_envelope() -> None:
    assert parse_point(point_blob(631018.5, 5337642.25)) == (631018.5, 5337642.25)
    assert parse_point(_blob_with_envelope(631018.5, 5337642.25)) == (631018.5, 5337642.25)
    with pytest.raises(ValueError, match='not a GeoPackage'):
        parse_point(b'XX' + point_blob(0, 0)[2:])
    with pytest.raises(ValueError, match='empty'):
        parse_point(b'GP\x00\x11' + point_blob(0, 0)[4:])
    line = b'GP\x00\x01' + struct.pack('<i', 25832) + b'\x01' + struct.pack('<I', 2)
    with pytest.raises(ValueError, match='not a point'):
        parse_point(line)


def test_reader_reads_position_heights_and_filters_extent(gpkg: Path) -> None:
    trees = read_trees(gpkg, Extent(-200, 200, -200, 200))
    assert [t.fid for t in trees] == [1, 2, 3, 4, 5, 6]
    for tree, (_, x, z, height) in zip(trees, TREES, strict=False):
        assert tree.x == pytest.approx(x, abs=0.01) and tree.z == pytest.approx(z, abs=0.01)
        assert tree.height == height
        assert tree.ground == pytest.approx(540 + tree.fid / 10)
    assert [t.fid for t in read_trees(gpkg, Extent(-200, 200, -200, 200), margin=5000)][-1] == 7


def test_reader_needs_the_table_in_utm(tmp_path: Path) -> None:
    path = write_synthetic_gpkg(tmp_path / 'wrong.gpkg', TREES[:1])
    connection = sqlite3.connect(path)
    connection.execute("UPDATE gpkg_geometry_columns SET srs_id = 4326")
    connection.commit()
    connection.close()
    with pytest.raises(ValueError, match='EPSG:25832'):
        read_trees(path)


def test_crop_keeps_only_the_town_and_reads_back(gpkg: Path, tmp_path: Path) -> None:
    target = tmp_path / 'klein.gpkg'
    assert crop(gpkg, target, Extent(-200, 200, -200, 200), margin=100) == 6
    small = read_trees(target, Extent(-200, 200, -200, 200))
    assert small == read_trees(gpkg, Extent(-200, 200, -200, 200))
    connection = sqlite3.connect(target)
    assert connection.execute('PRAGMA application_id').fetchone()[0] == 0x47504B47
    assert connection.execute("SELECT count(*) FROM sqlite_master WHERE name LIKE 'rtree%'").fetchone()[0] == 0
    connection.close()


def test_crown_radius_grows_with_height_within_bounds() -> None:
    assert crown_radius(5.5) == pytest.approx(1.9)  # the lowest tree in the file
    assert crown_radius(2) == CROWN_MIN
    assert crown_radius(15) == pytest.approx(3.8)
    assert crown_radius(60) == CROWN_MAX
    heights = [5.5, 8, 12, 20, 30, 40]
    assert [crown_radius(h) for h in heights] == sorted(crown_radius(h) for h in heights)


def _scene(town: tuple[Path, Path], gpkg: Path):  # noqa: ANN202
    osm_path, lod2_path = town
    lod2, _ = read_lod2(lod2_path)
    return build_scene(read_osm(osm_path), lod2, official=read_trees(gpkg, margin=100))


def test_tree_in_house_is_left_out_and_counted(town: tuple[Path, Path], gpkg: Path) -> None:
    scene = _scene(town, gpkg)
    positions = {(x, z) for x, z, _, _ in scene.official_trees}
    assert (160, 150) not in positions
    assert scene.stats['trees_official_in_building'] == 1
    assert scene.stats['trees_official_outside'] == 0  # read with 100 m margin, number 7 is beyond it


def test_crown_next_to_a_house(town: tuple[Path, Path], gpkg: Path) -> None:
    scene = _scene(town, gpkg)
    crowns = {(round(x / 10), round(z / 10)): (height, crown) for x, z, height, crown in scene.official_trees}
    # 12 m house, 2 m away, crown bottom of a 20 m tree from 6 m on: narrowed to the distance
    assert crowns[(47, 16)] == (200, 20)
    # 6 m house below the crown bottom of a 25 m tree (7.5 m): the estimate stays
    assert crowns[(-18, 14)] == (250, round(crown_radius(25) * 10))
    assert scene.stats['trees_official_narrowed'] == 1


def test_duplicates_and_osm_trees(town: tuple[Path, Path], gpkg: Path) -> None:
    scene = _scene(town, gpkg)
    assert scene.stats['trees_official_duplicates'] == 1
    in_forest = [t for t in scene.official_trees if t[1] == 1300]
    assert in_forest == [(0, 1300, 180, round(crown_radius(18) * 10))]
    # OSM tree at (5, 80) has an official one 3 m away: replaced, not drawn twice
    assert scene.stats['trees_osm_replaced'] == 1 and scene.stats['trees_osm_kept'] == 0
    assert (50, 800, 32) not in scene.trees


def test_no_drawn_trees_where_the_office_measured(town: tuple[Path, Path], gpkg: Path) -> None:
    scene = _scene(town, gpkg)
    # The only forest holds an official tree, so nothing is drawn; no gardens, rivers or green areas either
    assert scene.trees == []
    assert scene.stats['trees'] == 0 and scene.stats['woodland_areas_with_official'] == 1
    assert scene.stats['trees_official'] == 4


def test_drawn_trees_stay_in_forest_without_official_tree(town: tuple[Path, Path], tmp_path: Path) -> None:
    empty_forest = write_synthetic_gpkg(tmp_path / 'ohne-wald.gpkg', [TREES[1]])
    scene = _scene(town, empty_forest)
    assert scene.stats['trees_woodland'] > 0
    drawn = [t for t in scene.trees if t != (50, 800, 32)]
    assert len(drawn) == scene.stats['trees_woodland']
    assert all(1000 <= z <= 1600 for _, z, _ in drawn)  # only in the forest, nothing in gardens or along the river
    assert scene.stats['trees_osm_kept'] == 1  # no official tree near the OSM tree: it stays


def test_without_file_the_trees_are_drawn_as_before(town: tuple[Path, Path]) -> None:
    osm_path, lod2_path = town
    lod2, _ = read_lod2(lod2_path)
    scene = build_scene(read_osm(osm_path), lod2)
    assert scene.official_trees == [] and 'trees_official' not in scene.stats
    assert (50, 800, 32) in scene.trees


def test_tree_tile_round_trip() -> None:
    trees = [(4010, 4020, 255, 59), (4005, 4020, 60, 15), (7999, 4001, 383, 60)]
    data = encode_trees((1, 1), trees)
    assert read_header(data) == ('trees', (1, 1))
    decoded = decode_tile(data)
    assert decoded['official'] == sorted(trees, key=lambda t: (t[1], t[0]))


def test_build_writes_tree_tiles_with_their_own_licence(town: tuple[Path, Path], gpkg: Path, tmp_path: Path) -> None:
    osm_path, lod2_path = town
    result = build.build(osm_path, lod2_path, trees_path=gpkg)
    tree_files = [f for f in result.files if f.path.startswith('trees/')]
    assert tree_files and all(f.set == 'trees' for f in tree_files)
    assert result.manifest['sets']['trees']['license'] == 'CC BY 4.0'
    assert result.manifest['sets']['trees']['inputs'][0]['name'] == 'baeume.gpkg'
    assert any('trees' in e for e in result.manifest['tiles'])
    # OSM tiles hold no official tree
    for f in result.files:
        if f.path.startswith('osm/x'):
            assert 'official' not in decode_tile(f.data)
    text = build.trees_report(result, 'baeume.gpkg')
    assert '**Amtliche Bäume übernommen** (`trees/*.bin`) | 4 |' in text
    assert 'davon im Grundriss eines Gebäudes, weggelassen | 1 |' in text
    without = build.build(osm_path, lod2_path)
    assert 'trees' not in without.manifest['sets']
    assert not any(f.path.startswith('trees/') for f in without.files)


def test_build_command_with_and_without_tree_file(town: tuple[Path, Path], gpkg: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    osm_path, lod2_path = town
    out = tmp_path / 'city'
    report = tmp_path / 'trees-report.md'
    args = ['--osm', str(osm_path), '--lod2', str(lod2_path), '--out', str(out)]
    assert build.main([*args, '--trees', str(gpkg), '--trees-report', str(report)]) == 0
    assert list((out / 'trees').glob('*.bin')) and report.read_text(encoding='utf-8').startswith('# Einzelbäume')
    assert build.main([*args, '--trees', str(tmp_path / 'fehlt.gpkg')]) == 0
    assert 'single trees not found' in capsys.readouterr().err
    assert not list((out / 'trees').glob('*.bin'))  # stale tree tiles removed


def test_official_tree_dataclass_is_plain() -> None:
    tree = OfficialTree(1, 1.0, 2.0, 10.0, 540.0)
    assert (tree.fid, tree.x, tree.z, tree.height, tree.ground) == (1, 1.0, 2.0, 10.0, 540.0)
