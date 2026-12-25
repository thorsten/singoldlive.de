"""Spike "Gelände": unit tests on hand-made examples and the check values of ``data/raw/gelaende/AUFTRAG.md``.

Everything outside the ``raw`` section is a synthetic example (selbst gebautes Beispiel). The check values use the real
raw data and are skipped when it is missing, like ``test_check_values.py``.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np
import pytest

from scripts.city import terrain
from scripts.city.geo import EXTENT, Extent
from scripts.city.lod2 import read_lod2
from scripts.city.osm import read_osm
from scripts.city.scene import BRIDGE_FUNCTION, build_scene
from scripts.city.terrain import BASE, GroundPoint, Raster

from .conftest import REPO, raw_dir

OSM = raw_dir() / 'map.osm'
LOD2 = raw_dir() / 'schwabmuenchen-lod2.zip'
raw = pytest.mark.skipif(
    not (OSM.is_file() and LOD2.is_file()),
    reason=f'raw data missing: {OSM} and {LOD2} (set CITY_RAW_DIR or put the files into data/raw)',
)

#: Median ground height per 100 x 200 m in the strip z 0 to 200, from AUFTRAG.md: x from, metres above NHN.
STRIP = {-1000: 549.0, -800: 549.1, -600: 548.8, -500: 549.5, -400: 554.0, -300: 558.3, -200: 559.2, 0: 557.5, 200: 560.0}


# ---- synthetic ---------------------------------------------------------------------------------------------------
def _raster() -> Raster:
    # Nodes at x 0, 10, 20 and z 100, 110, 120; heights in decimetres
    return Raster(0, 100, np.array([[0, 10, 20], [30, 40, 50], [60, 70, 100]], dtype=np.int16))


def test_height_at_follows_the_drawn_triangles() -> None:
    raster = _raster()
    assert terrain.height_at(raster, 0, 100) == 0.0
    assert terrain.height_at(raster, 10, 110) == 4.0
    assert terrain.height_at(raster, 20, 120) == 10.0
    # The diagonal runs from (x0, z0) to (x1, z1): on it only these two corners count
    assert terrain.height_at(raster, 15, 115) == pytest.approx(7.0)
    # Triangle towards +x (corners 4.0, 5.0, 10.0) and towards +z (4.0, 7.0, 10.0), not the bilinear 6.5
    assert terrain.height_at(raster, 17.5, 112.5) == pytest.approx(4.0 + 0.75 * 1.0 + 0.25 * 5.0)
    assert terrain.height_at(raster, 12.5, 117.5) == pytest.approx(4.0 + 0.25 * 3.0 + 0.75 * 3.0)


def test_height_at_repeats_the_border_outside() -> None:
    raster = _raster()
    assert terrain.height_at(raster, -50, 90) == 0.0
    assert terrain.height_at(raster, 500, 500) == 10.0
    assert terrain.height_at(raster, 500, 105) == pytest.approx(3.5)


def _grid_points(height: float = 550.0) -> list[GroundPoint]:
    return [GroundPoint(f'b{x}_{z}', float(x), float(z), height) for x in range(0, 100, 20) for z in range(0, 100, 20)]


def test_clean_replaces_outliers_with_the_median_of_their_neighbours() -> None:
    points = _grid_points()
    points[12] = GroundPoint(points[12].id, points[12].x, points[12].z, 545.5)  # an underground garage
    points[3] = GroundPoint(points[3].id, points[3].x, points[3].z, 552.9)  # within 3 m: stays
    heights, outliers = terrain.clean(points)
    assert outliers == [points[12].id]
    assert heights[12] == 550.0
    assert heights[3] == 552.9


def test_clean_keeps_a_handful_of_points() -> None:
    heights, outliers = terrain.clean(_grid_points()[:5])
    assert outliers == [] and list(heights) == [550.0] * 5


def test_raster_is_flat_over_flat_ground_and_rounded_to_decimetres() -> None:
    points = _grid_points(553.04)
    raster = terrain.build_raster(points, np.array([p.height for p in points]), Extent(0, 80, 0, 40))
    assert raster.heights.shape == (5, 9)
    assert (raster.x0, raster.z0) == (0, 0)
    assert set(raster.heights.flatten().tolist()) == {10}


def test_raster_follows_a_slope() -> None:
    points = [GroundPoint(f'b{x}_{z}', float(x), float(z), 550 + x / 20) for x in range(0, 400, 20) for z in range(0, 100, 20)]
    raster = terrain.build_raster(points, np.array([p.height for p in points]), Extent(100, 300, 20, 60))
    row = raster.heights[2] / 10 + BASE
    assert all(b >= a for a, b in zip(row, row[1:], strict=False))
    assert row[0] == pytest.approx(555.0, abs=0.3) and row[-1] == pytest.approx(565.0, abs=0.3)


def test_encode_and_decode_are_inverse() -> None:
    raster = _raster()
    bases = {(0, 0): [-120, 35], (-1, 0): [], (-3, -1): [7]}
    data = terrain.encode(raster, bases)
    assert data[:4] == b'SLTR'
    decoded, decoded_bases = terrain.decode(data)
    assert (decoded.x0, decoded.z0) == (0, 100)
    assert np.array_equal(decoded.heights, raster.heights)
    assert decoded_bases == bases
    with pytest.raises(ValueError):
        terrain.decode(b'XXXX' + data[4:])
    with pytest.raises(ValueError):
        terrain.decode(data + b'\0')


def test_tiles_extent() -> None:
    assert terrain.tiles_extent(terrain.SPIKE_TILES) == Extent(-1200, 400, -400, 400)


def test_build_from_the_synthetic_town(town: tuple[Path, Path]) -> None:
    osm_path, lod2_path = town
    lod2, _ = read_lod2(lod2_path)
    assert [b.ground for b in lod2] == [540.0, 540.0, 540.0]
    scene = build_scene(read_osm(osm_path), lod2, EXTENT)
    result = terrain.build(lod2, scene, ((-1, 0), (0, 0)))
    # Every building stands on its own ground height, 12 m below the base
    assert result.bases == {(-1, 0): [-120], (0, 0): [-120, -120]}
    assert result.raster.heights.shape == (41, 81)
    assert set(result.raster.heights.flatten().tolist()) == {-120}
    numbers = terrain.summary(result)
    assert numbers['buildings'] == 3 and numbers['outliers'] == 0 and numbers['median'] == 540.0
    assert numbers['gzip'] == len(gzip.compress(result.data, 9, mtime=0))


def test_outliers_stand_on_the_raster(town: tuple[Path, Path]) -> None:
    osm_path, lod2_path = town
    lod2, _ = read_lod2(lod2_path)
    scene = build_scene(read_osm(osm_path), lod2, EXTENT)
    raster = Raster(-400, 0, np.full((41, 81), 25, dtype=np.int16))
    grounds = {b.id: b.ground for b in lod2}
    bases = terrain.building_bases(scene, ((0, 0), (1, 0)), EXTENT, raster, ['DEBY_LOD2_2'], grounds)
    assert bases == {(0, 0): [-120, 25], (1, 0): []}


def test_command_line_writes_the_file_twice_the_same(town: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    osm_path, lod2_path = town
    outputs = []
    for name in ('a', 'b'):
        assert terrain.main(['--osm', str(osm_path), '--lod2', str(lod2_path), '--out', str(tmp_path / name)]) == 0
        outputs.append((tmp_path / name / terrain.TERRAIN_FILE).read_bytes())
    assert outputs[0] == outputs[1]
    # Without a choice the raster covers the tiles with content: the synthetic town is two tiles wide and two deep
    printed = capsys.readouterr().out
    assert json.loads(printed.split('}\n')[0] + '}')['nodes'] == [81, 81]
    assert terrain.main(['--osm', str(osm_path), '--lod2', str(lod2_path), '--out', str(tmp_path / 'c'), '--spike']) == 0
    assert json.loads(capsys.readouterr().out)['nodes'] == [161, 81]
    with pytest.raises(SystemExit):
        terrain.main(['--osm', str(tmp_path / 'missing.osm'), '--lod2', str(lod2_path), '--out', str(tmp_path)])


# ---- raw: check values of AUFTRAG.md -----------------------------------------------------------------------------
@pytest.fixture(scope='module')
def result() -> terrain.TerrainResult:
    # Wie build.py: mit den Kacheln des DGM1 in data/raw/dgm1 kommt das Raster aus dem Geländemodell
    from scripts.city import dgm

    lod2, _ = read_lod2(LOD2)
    scene = build_scene(read_osm(OSM), lod2, EXTENT)
    paths = dgm.tile_paths(LOD2.parent / 'dgm1')
    raster = None
    if paths:
        grid, _covered = terrain.grid_extent(scene, EXTENT)
        fallback, _heights = terrain.lod2_raster(lod2, grid, EXTENT)
        raster, _stats = dgm.dgm_raster([dgm.read_tile(p) for p in paths], fallback, terrain.STEP)
    return terrain.build(lod2, scene, raster=raster)


@raw
def test_ground_heights_of_the_town(result: terrain.TerrainResult) -> None:
    numbers = terrain.summary(result)
    # AUFTRAG.md: 1st to 99th percentile 544.0 to 561.5 m, median 552.2 m, 38 outliers
    assert numbers['percentile1'] == pytest.approx(544.0, abs=0.15)
    assert numbers['median'] == 552.2
    assert numbers['percentile99'] == 561.5
    assert numbers['outliers'] == 38


@raw
@pytest.mark.parametrize(('x0', 'expected'), sorted(STRIP.items()))
def test_strip_medians_within_a_metre(result: terrain.TerrainResult, x0: int, expected: float) -> None:
    inside = [p.height for p in result.points if x0 <= p.x < x0 + 100 and 0 <= p.z < 200]
    assert float(np.median(inside)) == pytest.approx(expected, abs=1.0)
    # The raster where the houses stand: there it must repeat the check value. The median of all raster nodes of the
    # box is a weaker measure: it weighs the area evenly, the table weighs it by houses (box x 0: 33 houses at 557.2 m
    # in the northern half, 22 at 558.4 to 560.2 m in the southern one), and between the houses the raster is a guess.
    raster = result.raster
    under = [terrain.height_at(raster, p.x, p.z) + BASE for p in result.points if x0 <= p.x < x0 + 100 and 0 <= p.z < 200]
    assert float(np.median(under)) == pytest.approx(expected, abs=0.7)
    # Also the median of all raster nodes of the box stays close (largest: 1.2 m in the box at x 0, where DGM1 lies above
    # the lowest corners of the houses that the check value measures)
    columns = slice((x0 - raster.x0) // 10, (x0 - raster.x0) // 10 + 11)
    rows = slice((0 - raster.z0) // 10, (0 - raster.z0) // 10 + 21)
    assert raster.x0 + columns.start * 10 == x0 and raster.z0 + rows.start * 10 == 0
    assert abs(float(np.median(raster.heights[rows, columns])) / 10 + BASE - expected) <= 1.25


@raw
def test_raster_covers_the_whole_town_and_keeps_the_step(result: terrain.TerrainResult) -> None:
    raster = result.raster
    # 120 tiles: i -7 to 2, j -6 to 5
    assert (raster.x0, raster.z0, raster.heights.shape) == (-2800, -2400, (481, 401))
    assert len(result.bases) == 120 and set(terrain.SPIKE_TILES) <= set(result.bases)
    assert sum(len(v) for v in result.bases.values()) == 9425  # ohne das Brückenbauwerk über der Taubentalstraße
    # The step between Singold and station: about ten metres from west to east along z = 100
    west = terrain.height_at(raster, -800, 100) + BASE
    east = terrain.height_at(raster, -200, 100) + BASE
    assert 9.0 < east - west < 11.5


@raw
def test_buildings_stand_close_to_the_raster(result: terrain.TerrainResult) -> None:
    # Seit DGM1 (25.12.2026) ist das Raster gemessenes Gelände, die Häuser stehen auf ihrer tiefsten Ecke (LoD2).
    # Steht ein Haus tiefer als der Boden, steckt es nur etwas im Boden; steht es höher, decken die Wände bis 1,5 m
    # darunter (geometry/buildings.ts, SKIRT). Brückenbauwerke stehen zu Recht über Fluss oder Straße.
    lod2, _ = read_lod2(LOD2)
    centre = {b.id: b.footprint.centroid for b in lod2}
    function = {b.id: b.function for b in lod2}
    cleaned = dict(zip((p.id for p in result.points), result.cleaned, strict=True))
    signed = {
        p.id: cleaned[p.id] - BASE - terrain.height_at(result.raster, centre[p.id].x, centre[p.id].y)
        for p in result.points
        if function[p.id] != BRIDGE_FUNCTION
    }
    assert float(np.median([abs(v) for v in signed.values()])) < 0.3
    floating = sorted(k for k, v in signed.items() if v > 1.5)
    assert len(floating) <= 0.002 * len(signed), floating


@raw
def test_committed_file_is_reproduced_byte_for_byte(result: terrain.TerrainResult) -> None:
    committed = REPO / 'public' / 'city' / terrain.TERRAIN_FILE
    assert committed.read_bytes() == result.data


def test_start_tiles_stay_the_same_on_the_ground() -> None:
    # The engine puts the start view on the ground at its target (docs/PLAN.md 5.7); the tiles of the start view in
    # the committed manifest are still the ones that view sees
    import dataclasses

    from scripts.city.startview import START_CAMERAS, start_tiles

    raster, _ = terrain.decode((REPO / 'public' / 'city' / terrain.TERRAIN_FILE).read_bytes())
    manifest = json.loads((REPO / 'public' / 'city' / 'manifest.json').read_text(encoding='utf-8'))
    available = [(e['i'], e['j']) for e in manifest['tiles']]
    lifted = tuple(
        dataclasses.replace(c, target=(c.target[0], c.target[1] + terrain.height_at(raster, c.target[0], c.target[2]), c.target[2]))
        for c in START_CAMERAS
    )
    assert [list(t) for t in start_tiles(available, lifted)] == manifest['startView']['tiles']
