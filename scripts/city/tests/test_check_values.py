"""Check values (Prüfgrößen) of section 6 of ``docs/PLAN.md`` against the real raw data.

The raw files are not in git. The tests look in ``$CITY_RAW_DIR`` or, by default, in ``data/raw`` of the repository,
and are skipped with a reason when the files are missing (for example in the CI).
"""

from __future__ import annotations

import gzip
import hashlib
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.city import build
from scripts.city.binary import read_header
from scripts.city.geo import EXTENT, project
from scripts.city.lod2 import read_lod2
from scripts.city.osm import read_osm
from scripts.city.paths import decode_paths
from scripts.city.roads import decode_roads
from scripts.city.tiles import decode_tile
from scripts.city.trees import read_trees

from .conftest import REPO, raw_dir

OSM = raw_dir() / 'map.osm'
LOD2 = raw_dir() / 'schwabmuenchen-lod2.zip'
#: Optional: the AVV timetable (bus lines); without it the build leaves stops-avv.json out
GTFS = raw_dir() / 'avv' / 'GTFS_AVV.zip'
#: Optional: the single trees of the survey office, cut to the town (make trees-crop); without them trees are drawn
TREES = raw_dir() / 'baeume' / 'schwabmuenchen-baeume.gpkg'

pytestmark = pytest.mark.skipif(
    not (OSM.is_file() and LOD2.is_file()),
    reason=f'raw data missing: {OSM} and {LOD2} (set CITY_RAW_DIR or put the files into data/raw)',
)

#: Start view budget from the Phase 2 milestone.
START_VIEW_GZIP_LIMIT = 700_000
#: Budget of pois-osm.json (filter "Orte") after gzip.
POIS_GZIP_LIMIT = 25_000


@pytest.fixture(scope='module')
def result() -> build.BuildResult:
    return build.build(OSM, LOD2, trees_path=TREES if TREES.is_file() else None)


@pytest.fixture(scope='module')
def stats(result: build.BuildResult) -> dict[str, int]:
    return result.manifest['stats']


@pytest.fixture(scope='module')
def lod2_tiles(result: build.BuildResult) -> list[dict[str, object]]:
    return [decode_tile(f.data) for f in result.files if f.path.startswith('lod2/')]


def test_places_for_signs(result: build.BuildResult) -> None:
    data = json.loads(next(f.data for f in result.files if f.path == 'places-osm.json'))
    kinds = [entry[0] for entry in data['entries']]
    # Stand des OSM-Auszugs vom 22.12.2026: 21 Spielplätze (5 mit Namen), 2 Bäder, 4 Schulen, 2 Sporthallen, 8 Supermärkte
    assert {kind: kinds.count(kind) for kind in sorted(set(kinds))} == {
        'playground': 21,
        'pool': 2,
        'school': 4,
        'sports_hall': 2,
        'supermarket': 8,
    }
    assert ['pool', 'Freibad Singoldwelle', -8272, 7135] in data['entries']
    assert sum(1 for entry in data['entries'] if entry[0] == 'playground' and entry[1] != '') == 5


def test_places_with_opening_hours(result: build.BuildResult) -> None:
    # Gezählt am 24.12.2026 im Rohauszug: 141 Elemente mit opening_hours, davon 9 genau 24/7 und 6 mit PH;
    # 3 Defibrillatoren, 2 Toiletten, 4 Paketstationen, 14 Briefkästen, 4 Apotheken
    osm = read_osm(OSM)
    elements = [*osm.node_tags.values(), *(w.tags for w in osm.ways), *(r.tags for r in osm.relations)]
    hours = [t['opening_hours'] for t in elements if 'opening_hours' in t]
    assert (len(hours), hours.count('24/7'), sum(1 for h in hours if 'PH' in h)) == (141, 9, 6)
    expected = {'defibrillator': 3, 'toilets': 2, 'parcel_locker': 4, 'post_box': 14, 'pharmacy': 4}
    raw = {
        'defibrillator': sum(1 for t in elements if t.get('emergency') == 'defibrillator'),
        **{kind: sum(1 for t in elements if t.get('amenity') == kind) for kind in ('toilets', 'parcel_locker', 'post_box', 'pharmacy')},
    }
    assert raw == expected
    poi_file = next(f for f in result.files if f.path == build.POIS_FILE)
    kinds = [entry[1] for entry in json.loads(poi_file.data)['entries']]
    assert {kind: kinds.count(kind) for kind in expected} == expected
    assert poi_file.set == 'osm' and result.manifest['pois'] == build.POIS_FILE
    assert poi_file.gzip_size <= POIS_GZIP_LIMIT


def test_lod2_buildings_in_all_six_tiles() -> None:
    buildings, sources = read_lod2(LOD2)
    assert len(sources) == 6
    assert len(buildings) == 11_638


def test_lod2_buildings_in_extent(stats: dict[str, int], lod2_tiles: list[dict[str, object]]) -> None:
    # Ohne das Brückenbauwerk über der Taubentalstraße (webgl/Bridges.ts zeichnet die Brücke), 25.12.2026
    assert stats['lod2_in_extent'] + stats['lod2_bridges_skipped'] == 9_426
    assert stats['lod2_bridges_skipped'] == 1
    assert sum(len(t['buildings']) for t in lod2_tiles) == 9_425  # 9 426 ohne das Brückenbauwerk über der Taubentalstraße


def test_osm_only_buildings(stats: dict[str, int], result: build.BuildResult) -> None:
    assert stats['osm_only_buildings'] == 135
    decoded = [decode_tile(f.data) for f in result.files if f.path.startswith('osm/x')]
    assert sum(len(t.get('buildings', [])) for t in decoded) == 135


def test_buildings_with_address(stats: dict[str, int], result: build.BuildResult) -> None:
    assert stats['lod2_with_address'] == 4_366
    files = {f.path: json.loads(f.data) for f in result.files if f.path.startswith('addresses')}
    on_lod2 = sum(1 for f in files.values() for e in f['entries'] if e[4] == 'lod2')
    assert on_lod2 == 4_366


def test_street_names(stats: dict[str, int]) -> None:
    assert stats['street_names'] == 239


def test_charging_sites_in_osm(stats: dict[str, int]) -> None:
    assert stats['charging_stations'] == 17


@pytest.mark.skipif(TREES.is_file(), reason='with the single trees of the survey office the drawn trees are gone')
def test_drawn_trees_without_official_ones(stats: dict[str, int], result: build.BuildResult) -> None:
    assert stats['trees'] == 23_323
    decoded = [decode_tile(f.data) for f in result.files if f.path.startswith('osm/x')]
    assert sum(len(t.get('trees', [])) for t in decoded) == 23_323


@pytest.mark.skipif(not TREES.is_file(), reason=f'single trees missing: {TREES} (make trees-crop)')
def test_official_trees(stats: dict[str, int], result: build.BuildResult) -> None:
    # Gezählt am 27.12.2026 (Los 126027 Königsbrunn, Aktualität 2026, var/trees-report.md): 26 238 Bäume im Ausschnitt,
    # 7 davon im Grundriss eines Gebäudes; von 24 Einzelbäumen aus OSM bleiben 6, gezeichnet werden noch 6 (Wald ohne
    # amtlichen Baum)
    assert len(read_trees(TREES)) == 26_238
    assert stats['trees_official'] == 26_231 and stats['trees_official_in_building'] == 7
    assert stats['trees_official_duplicates'] == 0
    assert (stats['trees_osm_kept'], stats['trees_osm_replaced'], stats['trees_woodland']) == (6, 18, 6)
    assert stats['trees'] == 12
    official = [decode_tile(f.data) for f in result.files if f.path.startswith('trees/')]
    assert sum(len(t['official']) for t in official) == 26_231
    assert all(f.set == 'trees' for f in result.files if f.path.startswith('trees/'))
    drawn = [decode_tile(f.data) for f in result.files if f.path.startswith('osm/x')]
    assert sum(len(t.get('trees', [])) for t in drawn) == 12
    heights = sorted(h for t in official for _x, _z, h, _c in t['official'])
    assert heights[0] == 55 and heights[-1] == 386  # 5,5 bis 38,6 m


@pytest.mark.skipif(not TREES.is_file(), reason=f'single trees missing: {TREES} (make trees-crop)')
def test_official_trees_meet_the_osm_trees() -> None:
    # Umrechnung an bekannten Punkten: Wo OSM einen Baum einträgt, steht der amtliche im Mittel keine 2,5 m daneben
    trees = read_trees(TREES)
    osm = read_osm(OSM)
    near = []
    for node, tags in osm.node_tags.items():
        if tags.get('natural') == 'tree':
            x, z = osm.nodes[node]
            if EXTENT.x0 <= x <= EXTENT.x1 and EXTENT.z0 <= z <= EXTENT.z1:
                near.append(min(math.dist((x, z), (t.x, t.z)) for t in trees))
    close = sorted(d for d in near if d <= 5)
    assert len(close) == 18
    assert close[len(close) // 2] < 2.5


@pytest.mark.parametrize(('name', 'x', 'z', 'height'), [('St. Michael', -323, -20, 68.8), ('Wasserturm', -154, -175, 42.3)])
def test_landmark_heights(lod2_tiles: list[dict[str, object]], name: str, x: float, z: float, height: float) -> None:
    near = [
        b['height'] / 10
        for t in lod2_tiles
        for b in t['buildings']
        if math.dist((b['cx'] / 10, b['cz'] / 10), (x, z)) < 22
    ]
    assert near, f'no LoD2 building near {name}'
    assert max(near) == height


def test_origin_and_axes() -> None:
    assert project(10.7625, 48.1785) == (0.0, 0.0)
    assert project(10.77, 48.1785)[0] > 0  # x = east
    assert project(10.7625, 48.17)[1] > 0  # z = south


def test_extent(result: build.BuildResult) -> None:
    assert (EXTENT.x0, EXTENT.x1, EXTENT.z0, EXTENT.z1) == (-2560, 1000, -2378, 2043)
    assert result.manifest['bounds'] == {'x0': -2560, 'x1': 1000, 'z0': -2378, 'z1': 2043}
    for t in result.manifest['tiles']:
        x0, z0, x1, z1 = t['bounds']
        assert x1 > -2560 and x0 < 1000 and z1 > -2378 and z0 < 2043


def test_licences_stay_separate(result: build.BuildResult) -> None:
    for f in result.files:
        if f.path.endswith('.bin'):
            assert read_header(f.data)[0] == f.set == f.path.split('/')[0]
        elif f.path == build.TERRAIN_FILE:
            # Height raster: own format, built from LoD2 only (test_height_raster_in_the_manifest)
            assert f.set == 'lod2'
        else:
            assert json.loads(f.data)['set'] == f.set


def test_start_view_under_budget(result: build.BuildResult) -> None:
    start = {tuple(t) for t in result.manifest['startView']['tiles']}
    paths = {e.get(s) for e in result.manifest['tiles'] if (e['i'], e['j']) in start for s in ('lod2', 'osm', 'trees')}
    paths |= {build.TRAINS_FILE, build.TERRAIN_FILE}
    total = sum(len(gzip.compress(f.data, 9, mtime=0)) for f in result.files if f.path in paths)
    assert 0 < total < START_VIEW_GZIP_LIMIT


def _run_build(out: Path, hash_seed: str) -> dict[str, str]:
    env = dict(os.environ, PYTHONHASHSEED=hash_seed)
    command = [sys.executable, '-m', 'scripts.city.build', '--osm', str(OSM), '--lod2', str(LOD2), '--out', str(out)]
    if GTFS.is_file():
        command += ['--gtfs', str(GTFS)]
    if TREES.is_file():
        command += ['--trees', str(TREES)]
    subprocess.run(command, cwd=REPO, env=env, check=True, capture_output=True)
    return {
        str(p.relative_to(out)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.rglob('*')) if p.is_file()
    }


def test_two_builds_are_byte_identical(tmp_path: Path) -> None:
    first = _run_build(tmp_path / 'a', '1')
    second = _run_build(tmp_path / 'b', '2')
    assert first == second
    assert 'manifest.json' in first and len(first) > 100
    assert 'stops-osm.json' in first and 'pois-osm.json' in first
    assert ('stops-avv.json' in first) == GTFS.is_file()
    assert any(name.startswith('trees/') for name in first) == TREES.is_file()


def _near(value: float, expected: float, tolerance: float = 0.03) -> bool:
    return abs(value - expected) <= tolerance * expected


def test_path_network(stats: dict[str, int], result: build.BuildResult) -> None:
    # Gezählt am 23.12.2026 (data/raw/route/AUFTRAG.md): zu Fuß 10 589 Knoten, 4 398 Kreuzungen und Enden, 277 km,
    # größter zusammenhängender Teil 98 % der Knoten; 1 679 private Wege im Auszug. Abweichung bis 3 %.
    assert _near(stats['paths_foot_nodes'], 10589)
    assert _near(stats['paths_foot_junctions'], 4398)
    assert _near(stats['paths_foot_m'], 277_000)
    assert _near(stats['paths_foot_largest_permille'], 980)
    assert _near(stats['paths_private_ways'], 1679)
    paths = next(f for f in result.files if f.path == 'osm/paths.bin')
    assert paths.set == 'osm'
    assert paths.gzip_size <= 100_000
    assert result.manifest['paths'] == 'osm/paths.bin'
    network = decode_paths(paths.data)
    assert [ref for ref, _x, _z in network.platforms] == [1, 2, 3]


def test_road_network(stats: dict[str, int], result: build.BuildResult) -> None:
    # Gezählt am 25.12.2026 beim ersten Bau: 927 Kanten, 90,2 km öffentliche Straßen, davon 34,4 km mit höchstens 30 km/h
    # und 5,7 km verkehrsberuhigte Bereiche; 118 Kanten Einbahn, 5 mit Tempo 30 zu bestimmten Zeiten. Abweichung bis 3 %.
    assert _near(stats['roads_edges'], 927)
    assert _near(stats['roads_m'], 90_178)
    assert _near(stats['roads_30_m'], 34_440)
    assert _near(stats['roads_living_m'], 5_735)
    assert _near(stats['roads_oneway_edges'], 118)
    assert stats['roads_conditional_edges'] == 5
    roads = next(f for f in result.files if f.path == build.ROADS_FILE)
    assert roads.set == 'osm' and result.manifest['roads'] == build.ROADS_FILE
    assert roads.gzip_size <= 30_000
    network = decode_roads(roads.data)
    assert len(network.edges) == stats['roads_edges']


def test_height_raster_in_the_manifest(result: build.BuildResult) -> None:
    # The raster holds LoD2 only; manifest names path, checksum and licence, and it stays small after gzip
    raster = next(f for f in result.files if f.path == build.TERRAIN_FILE)
    entry = result.manifest['terrain']
    assert raster.set == 'lod2' and entry['set'] == 'lod2'
    assert entry['path'] == build.TERRAIN_FILE and entry['sha256'] == raster.sha256 and entry['bytes'] == len(raster.data)
    assert entry['license'] == 'CC BY 4.0' and 'bearbeitet' in entry['modified']
    assert {'path': raster.path, 'set': 'lod2', 'bytes': len(raster.data), 'sha256': raster.sha256} in result.manifest['files']
    assert raster.gzip_size <= 100_000


def test_waterways_in_flow_direction(result: build.BuildResult) -> None:
    water = next(f for f in result.files if f.path == build.WATER_FILE)
    assert water.set == 'osm' and result.manifest['water'] == build.WATER_FILE
    ways = decode_tile(water.data)['ways']
    assert ways and {kind for kind, _width, _line in ways} == {'W'}
    # The longest line is the Singold through the town (8.5 m wide); it flows north, so z falls by over 4 km
    width, singold = max(((width, line) for _kind, width, line in ways), key=lambda way: len(way[1]))
    assert width == 85 and singold[-1][1] < singold[0][1] - 40_000
