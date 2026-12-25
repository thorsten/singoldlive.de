"""Unit tests on synthetic inputs (selbst gebaute Beispiele, see ``conftest.py``); no raw data needed."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest
from shapely.geometry import Point, Polygon

from scripts.city import addresses, build, places
from scripts.city.binary import (
    HEADER,
    Reader,
    Writer,
    header,
    iter_sections,
    read_header,
    section,
    unzigzag,
    zigzag,
)
from scripts.city.geo import EXTENT, Extent, project, quantize, tile_of, tile_range
from scripts.city.lod2 import read_lod2
from scripts.city.osm import read_osm
from scripts.city.scene import Area, Building, Scene, WayLine, area_kind, build_scene, make_polygon, split_into_rectangles
from scripts.city.startview import START_CAMERAS, Camera, footprint, start_tiles
from scripts.city.tiles import decode_tile, encode_lod2, encode_osm, encode_trains, encode_water, split_scene, tile_name

from .conftest import SyntheticOsm, gml_file, rectangle, synthetic_building, write_lod2_zip

pytestmark = pytest.mark.filterwarnings('error')


# ---- geo -----------------------------------------------------------------------------------------------------------
def test_origin_and_axes() -> None:
    assert project(10.7625, 48.1785) == (0.0, 0.0)
    east, _ = project(10.7725, 48.1785)
    _, south = project(10.7625, 48.1685)
    assert east > 0
    assert south > 0


def test_quantize_to_decimetres() -> None:
    assert quantize(68.84) == 688
    assert quantize(-0.04) == 0
    assert quantize(-2560) == -25600


def test_tile_of_and_range() -> None:
    assert tile_of(0, 0) == (0, 0)
    assert tile_of(3999, 3999) == (0, 0)
    assert tile_of(4000, -1) == (1, -1)
    assert tile_of(-25600, 20430) == (-7, 5)
    columns, rows = tile_range(EXTENT)
    assert (columns.start, columns.stop, rows.start, rows.stop) == (-7, 3, -6, 6)


# ---- binary --------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize('value', [0, 1, -1, 63, -64, 64, 127, 128, 300, -300, 2**31, -(2**31), 10**12])
def test_zigzag_varint_round_trip(value: int) -> None:
    assert unzigzag(zigzag(value)) == value
    w = Writer()
    w.svar(value)
    w.uvar(abs(value))
    r = Reader(w.bytes())
    assert r.svar() == value
    assert r.uvar() == abs(value)
    assert r.at_end()


def test_varint_bytes_are_little_endian_groups() -> None:
    w = Writer()
    w.uvar(300)
    assert w.bytes() == bytes([0xAC, 0x02])


def test_writer_rejects_out_of_range() -> None:
    with pytest.raises(ValueError):
        Writer().uvar(-1)
    with pytest.raises(ValueError):
        Writer().u8(256)


def test_polyline_round_trip_with_origin() -> None:
    points = [(4100, -3990), (4100, -3990), (4200, -3000), (-5, 7)]
    w = Writer()
    w.polyline(points, (4000, -4000))
    assert Reader(w.bytes()).polyline((4000, -4000)) == points


def test_header_and_sections() -> None:
    data = header('lod2', (-7, 5)) + section(1, 2, b'ab') + section(9, 0, b'')
    assert data[:4] == b'SLCT'
    assert HEADER.size == 12
    assert read_header(data) == ('lod2', (-7, 5))
    assert int.from_bytes(data[8:10], 'little', signed=True) == -7
    assert int.from_bytes(data[10:12], 'little', signed=True) == 5
    sections = [(kind, count, r.data[r.offset : r.end]) for kind, count, r in iter_sections(data)]
    assert sections == [(1, 2, b'ab'), (9, 0, b'')]


@pytest.mark.parametrize(
    'data',
    [b'XXXX' + bytes(6), b'SLCT' + bytes([2, 1, 0, 0, 0, 0, 0, 0]), b'SLCT' + bytes([1, 9, 0, 0, 0, 0, 0, 0]), b'SL'],
)
def test_bad_headers_are_rejected(data: bytes) -> None:
    with pytest.raises(ValueError):
        read_header(data)


def test_truncated_section_is_rejected() -> None:
    data = header('osm', (0, 0)) + bytes([4, 1, 50]) + b'xx'  # declares 50 payload bytes, has 2
    with pytest.raises(ValueError):
        list(iter_sections(data))


# ---- readers -------------------------------------------------------------------------------------------------------
def test_read_osm(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    tree = osm.node(12, -34, {'natural': 'tree'})
    osm.node(0, 0, {'amenity': 'charging_station'})
    way = osm.way([(0, 0), (10, 0)], {'highway': 'residential'})
    osm.relation([('way', way, 'outer')], {'type': 'multipolygon', 'landuse': 'grass'})
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    data = read_osm(path)
    x, z = data.nodes[tree]
    assert (round(x, 3), round(z, 3)) == (12.0, -34.0)
    assert data.node_tags[tree] == {'natural': 'tree'}
    assert len(data.nodes) == 4
    assert data.ways[0].tags == {'highway': 'residential'}
    assert len(data.way_points(data.ways[0])) == 2
    assert data.relations[0].members[0].role == 'outer'
    assert len(data.charging_stations()) == 1
    assert data.latest_timestamp == '2021-06-01T12:00:00Z'


def test_read_lod2_from_zip_and_directory(tmp_path: Path) -> None:
    a = gml_file([synthetic_building('B1', 0, 0, 10, 8, 7.25, address='Lange Gasse 12 a'), synthetic_building('B2', 20, 0, 24, 3, 3)])
    b = gml_file([synthetic_building('B1', 0, 0, 10, 8, 7.25), synthetic_building('B3', 40, 0, 50, 10, 5, address='Am Bach')])
    archive = write_lod2_zip(tmp_path / 'lod2.zip', {'b.gml': b, 'a.gml': a, 'readme.txt': 'x'})
    folder = tmp_path / 'dir'
    folder.mkdir()
    (folder / 'a.gml').write_text(a, encoding='utf-8')
    (folder / 'b.gml').write_text(b, encoding='utf-8')
    from_zip, sources = read_lod2(archive)
    from_dir, _ = read_lod2(folder)
    assert [s.name for s in sources] == ['a.gml', 'b.gml']
    assert sources[0].sha256 == hashlib.sha256(a.encode()).hexdigest()
    assert [x.id for x in from_zip] == ['B1', 'B2', 'B3'] == [x.id for x in from_dir]
    first = from_zip[0]
    assert first.height == 7.25
    assert (first.street, first.number) == ('Lange Gasse', '12a')
    assert from_zip[2].number == ''  # street without number is no address
    assert first.footprint.area == pytest.approx(80, rel=1e-3)
    assert {s.kind for s in first.surfaces} == {'G', 'R', 'W'}
    roof = next(s for s in first.surfaces if s.kind == 'R')
    assert len(roof.points) == 4
    assert all(abs(h - 7.25) < 1e-6 for _, _, h in roof.points)  # heights above ground
    minx, minz, maxx, maxz = first.footprint.bounds
    assert (round(minx, 2), round(minz, 2), round(maxx, 2), round(maxz, 2)) == (0, 0, 10, 8)


# ---- scene ---------------------------------------------------------------------------------------------------------
def test_make_polygon_repairs_or_rejects() -> None:
    assert make_polygon([(0, 0), (1, 0), (0, 0)]) is None
    bow_tie = make_polygon([(0, 0), (4, 4), (4, 0), (0, 4), (0, 0)])
    assert bow_tie is not None and bow_tie.is_valid


def test_split_into_rectangles() -> None:
    l_shape = Polygon([(0, 0), (20, 0), (20, 8), (8, 8), (8, 16), (0, 16)])
    rects = split_into_rectangles(l_shape)
    assert rects is not None and len(rects) == 2
    # rectangles may overlap (prototype behaviour): 20 x 8 m and 8 x 16 m
    assert sorted((w, h) for _, _, w, h, _ in rects) == [(160, 80), (200, 80)]
    assert all(0 <= angle < 1800 for *_, angle in rects)
    assert split_into_rectangles(Point(0, 0).buffer(10)) is None


@pytest.mark.parametrize(
    ('tags', 'kind'),
    [
        ({'landuse': 'forest'}, 'forest'),
        ({'leisure': 'pitch', 'sport': 'tennis'}, 'pitch_hard'),
        ({'leisure': 'pitch', 'sport': 'soccer'}, 'pitch_grass'),
        ({'leisure': 'pitch'}, 'pitch'),
        ({'natural': 'water'}, 'water'),
        ({'amenity': 'parking'}, 'parking'),
        ({'landuse': 'industrial'}, None),
        ({'landuse': 'retail'}, None),
        ({'landuse': 'brownfield'}, 'developed'),
        ({'highway': 'residential'}, None),
    ],
)
def test_area_kind(tags: dict[str, str], kind: str | None) -> None:
    assert area_kind(tags) == kind


def test_build_scene_on_synthetic_town(town: tuple[Path, Path]) -> None:
    osm_path, lod2_path = town
    lod2, _ = read_lod2(lod2_path)
    scene = build_scene(read_osm(osm_path), lod2)
    stats = scene.stats
    assert stats['lod2_all'] == 3
    assert stats['lod2_in_extent'] == 3
    assert stats['osm_only_buildings'] == 1
    assert stats['charging_stations'] == 1
    sources = sorted((b.source, b.street, b.number, b.address_source) for b in scene.buildings)
    assert sources == [
        ('lod2', 'Hauptstraße', '1', 'osm'),  # OSM outline replaced, its address moved to the LoD2 model
        ('lod2', 'Hauptstraße', '5b', 'lod2'),  # official address, spaces removed from the number
        ('lod2', 'Mühlweg', '7', 'lod2'),
        ('osm', 'Mühlweg', '3a', 'osm'),  # OSM-only building, address from a node inside the outline
    ]
    assert stats['street_names'] == 2
    by_number = {b.number: b for b in scene.buildings}
    assert by_number['3a'].rects  # L shape split into rectangles for an estimated roof
    assert by_number['5b'].height == 120
    assert {a.kind for a in scene.areas} == {'forest', 'pitch_grass'}
    assert {w.kind for w in scene.ways} == {'R', 'G', 'W'}
    assert len(scene.platforms) == 1
    assert len(scene.trains) == 2 and all(len(t) >= 2 for t in scene.trains)
    assert len(scene.silos) == 1
    assert stats['trees'] == len(scene.trees) > 1
    assert (50, 800, 32) in scene.trees  # measured tree


def test_scene_is_deterministic(town: tuple[Path, Path]) -> None:
    osm_path, lod2_path = town
    first = build.build(osm_path, lod2_path)
    second = build.build(osm_path, lod2_path)
    assert [(f.path, f.data) for f in first.files] == [(f.path, f.data) for f in second.files]
    assert first.manifest == second.manifest
    # Height raster and waterways belong to every build: raster in the LoD2 set, waterways in the OSM set
    sets = {f.path: f.set for f in first.files}
    assert sets[build.TERRAIN_FILE] == 'lod2' and sets[build.WATER_FILE] == 'osm'
    assert first.manifest['terrain']['path'] == build.TERRAIN_FILE and first.manifest['water'] == build.WATER_FILE


def test_water_file_keeps_whole_lines_in_their_direction() -> None:
    ways = [
        WayLine('W', 26, [(0.0, 900.0), (0.04, 500.0), (10.0, 100.0)]),
        WayLine('R', 0, [(0.0, 0.0), (5.0, 5.0)]),
        WayLine('W', 16, [(3.0, 3.0), (3.01, 3.02)]),
    ]
    tile = decode_tile(encode_water(ways))
    # Only waterways, quantised to decimetres; a line that shrinks to one point falls away
    assert tile['ways'] == [('W', 26, [(0, 9000), (0, 5000), (100, 1000)])]
    assert 'ways' not in decode_tile(encode_water([]))


# ---- tiling and encoding -------------------------------------------------------------------------------------------
def _box_building(source: str, cx: int, cz: int) -> Building:
    b = Building(source=source, kind='h', height=95, cx=cx, cz=cz)
    if source == 'lod2':
        b.vertices = [(-50, -40, 0), (50, -40, 0), (50, 40, 0), (-50, 40, 0), (-50, -40, 95)]
        b.faces = [(True, [4, 0, 1]), (False, [0, 1, 2, 3])]
    else:
        b.ring = [(cx - 30, cz - 30), (cx + 30, cz - 30), (cx + 30, cz + 30)]
    return b


def test_split_scene_clips_and_assigns() -> None:
    scene = Scene()
    scene.buildings = [_box_building('lod2', 100, 100), _box_building('osm', -100, 100), _box_building('lod2', 4100, 100)]
    scene.areas = [Area('forest', Polygon(rectangle(-50, 10, 50, 30)))]
    scene.ways = [WayLine('R', 0, [(-10.0, 5.0), (10.0, 5.0)])]
    scene.trees = [(10, 10, 40), (-10, 10, 40)]
    scene.platforms = [Polygon(rectangle(395, 0, 405, 10))]
    tiles = split_scene(scene, Extent(-800, 800, -400, 400))
    assert sorted(tiles) == [(-1, 0), (0, 0), (1, 0)]
    assert len(tiles[(0, 0)].lod2) == 1 and len(tiles[(1, 0)].lod2) == 1
    assert len(tiles[(-1, 0)].osm) == 1
    left = tiles[(-1, 0)].areas[0][1][0]
    right = tiles[(0, 0)].areas[0][1][0]
    assert max(x for x, _ in left) == 0 and min(x for x, _ in right) == 0
    assert tiles[(0, 0)].ways[0][2] == [(0, 50), (100, 50)]
    assert len(tiles[(0, 0)].platforms) == 1 and len(tiles[(1, 0)].platforms) == 1
    assert tiles[(-1, 0)].trees == [(-10, 10, 40)]
    assert not tiles[(1, 0)].areas


def test_rings_are_counter_clockwise() -> None:
    scene = Scene()
    scene.areas = [Area('meadow', Polygon(list(reversed(rectangle(1, 1, 30, 30)))))]
    ring = split_scene(scene, Extent(0, 100, 0, 100))[(0, 0)].areas[0][1][0]
    signed = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1], strict=True))
    assert signed > 0


def test_tile_round_trip() -> None:
    scene = Scene()
    lod2 = _box_building('lod2', -3990, 7990)
    osm_ring = _box_building('osm', -3000, 7000)
    osm_rect = Building(source='osm', kind='g', height=26, cx=-2000, cz=6000, rects=[(-2010, 6005, 60, 30, 1799)])
    scene.buildings = [lod2, osm_ring, osm_rect]
    scene.areas = [Area('water', Polygon(rectangle(-390, 610, -310, 700), [rectangle(-380, 620, -370, 630)]))]
    scene.ways = [WayLine('W', 85, [(-399.0, 650.0), (-301.0, 655.5)])]
    scene.trees = [(-3500, 6500, 28), (-3600, 6400, 32), (-3500, 6400, 41)]
    scene.silos = [(-3100, 6100, 35)]
    scene.chimneys = [(-3200, 6200)]
    scene.platforms = [Polygon(rectangle(-350, 640, -340, 645))]
    tiles = split_scene(scene, Extent(-400, -1, 400, 799))
    content = tiles[(-1, 1)]
    decoded = decode_tile(encode_lod2((-1, 1), content.lod2))
    assert decoded['set'] == 'lod2' and decoded['tile'] == (-1, 1)
    [b] = decoded['buildings']
    assert (b['kind'], b['height'], b['cx'], b['cz']) == ('h', 95, -3990, 7990)
    assert b['vertices'] == lod2.vertices and b['faces'] == lod2.faces
    decoded = decode_tile(encode_osm((-1, 1), content))
    assert decoded['set'] == 'osm'
    ring_b, rect_b = decoded['buildings']
    assert ring_b['ring'] == osm_ring.ring and not ring_b['rects']
    assert rect_b['rects'] == [(-2010, 6005, 60, 30, 1799)] and rect_b['kind'] == 'g'
    assert decoded['areas'] == [(k_name, rings) for k_name, rings in [('water', [r for r in content.areas[0][1]])]]
    assert len(decoded['areas'][0][1]) == 2  # with hole
    assert decoded['ways'] == [('W', 85, content.ways[0][2])]
    assert sorted(decoded['trees']) == sorted(scene.trees)
    assert decoded['silos'] == scene.silos and decoded['chimneys'] == scene.chimneys
    assert decoded['platforms'] == content.platforms
    trains = decode_tile(encode_trains([[(0, 0), (-10, 25600)], [(5, 5)]]))
    assert trains['trains'] == [[(0, 0), (-10, 25600)], [(5, 5)]]


def test_osm_tile_without_content_has_only_header() -> None:
    from scripts.city.tiles import TileContent

    assert encode_osm((0, 0), TileContent()) == header('osm', (0, 0))
    assert not TileContent().has_osm()


def test_tile_name() -> None:
    assert tile_name((-7, 0)) == 'x-7z0'


# ---- addresses -----------------------------------------------------------------------------------------------------
def test_number_key_orders_naturally() -> None:
    assert sorted(['10a', '2', '10', '1/2', ''], key=addresses.number_key) == ['', '1/2', '2', '10', '10a']


def test_addresses_split_by_licence_and_resolve() -> None:
    scene = Scene()
    a = _box_building('lod2', 100, 100)
    a.street, a.number, a.address_source = 'Bahnhofstraße', '10', 'lod2'
    b = _box_building('lod2', 200, 100)
    b.street, b.number, b.address_source = 'Bahnhofstraße', '2', 'osm'
    c = _box_building('osm', -100, 100)
    c.street, c.number, c.address_source = 'Am Bach', '1', 'osm'
    scene.buildings = [a, b, c]
    tiles = split_scene(scene, Extent(-400, 400, 0, 400))
    entries = addresses.collect(tiles)
    assert [e[:2] for e in entries['lod2']] == [('Bahnhofstraße', '10')]
    assert [e[:2] for e in entries['osm']] == [('Am Bach', '1'), ('Bahnhofstraße', '2')]
    parsed = json.loads(addresses.encode(entries['osm'], {'set': 'osm', 'license': 'ODbL 1.0'}))
    assert parsed['license'] == 'ODbL 1.0' and parsed['streets'] == ['Am Bach', 'Bahnhofstraße']
    assert parsed['fields'] == list(addresses.ADDRESS_FIELDS)
    first = parsed['entries'][1]
    assert first[0] == 1 and first[4] == 'lod2'
    assert addresses.building_for(first, tiles) is b
    assert addresses.building_for(parsed['entries'][0], tiles) is c


# ---- start view ----------------------------------------------------------------------------------------------------
def test_places_by_kind_merged_and_inside_the_extent(tmp_path: Path) -> None:
    # Synthetic example: names are made up
    osm = SyntheticOsm()
    osm.node(100, 50, {'shop': 'supermarket', 'name': 'Markt am Bach', 'brand': 'Beispiel'})
    osm.node(120, 50, {'shop': 'supermarket'})
    osm.node(130, 50, {'shop': 'bakery', 'name': 'Backstube'})
    osm.way([(0, 0), (20, 0), (20, 10), (0, 10)], {'amenity': 'school', 'name': 'Grundschule', 'building': 'school'}, closed=True)
    osm.way([(60, 0), (80, 0), (80, 10), (60, 10)], {'amenity': 'school', 'name': 'Grundschule', 'building': 'yes'}, closed=True)
    # schoolyard next to the school, mapped with an older name: no sign of its own
    osm.way([(0, 20), (80, 20), (80, 60), (0, 60)], {'amenity': 'school', 'name': 'Volksschule'}, closed=True)
    osm.way([(900, 0), (920, 0), (920, 10)], {'amenity': 'school', 'name': 'Grundschule'})
    osm.way([(0, 200), (40, 200), (40, 220)], {'leisure': 'sports_centre', 'sport': 'swimming', 'name': 'Freibad'})
    osm.way([(0, 300), (40, 300)], {'leisure': 'sports_centre', 'sport': 'multi', 'name': 'Sportplatz'})
    osm.way([(0, 400), (40, 400)], {'leisure': 'sports_centre', 'sport': 'multi', 'name': 'Halle', 'building': 'yes'})
    osm.way([(0, 700), (40, 700)], {'leisure': 'sports_hall', 'name': 'Turnhalle'})
    osm.node(5000, 0, {'amenity': 'school', 'name': 'Schule außerhalb'})
    # playgrounds: with or without a name, never merged, not when private
    osm.node(300, 900, {'leisure': 'playground'})
    osm.way([(310, 900), (330, 900), (330, 920)], {'leisure': 'playground'})
    osm.way([(400, 900), (420, 900)], {'leisure': 'playground', 'name': 'Spielplatz am Bach', 'access': 'yes'})
    osm.node(500, 900, {'leisure': 'playground', 'access': 'private'})
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    found = places.collect(read_osm(path), EXTENT)
    assert found == [
        ('playground', '', 3000, 9000),
        ('playground', '', 3233, 9067),
        ('playground', 'Spielplatz am Bach', 4100, 9000),
        ('pool', 'Freibad', 267, 2067),
        # two buildings of one school, 60 m apart: one sign in the middle; the third is far away
        ('school', 'Grundschule', 400, 50),
        ('school', 'Grundschule', 9133, 33),
        ('sports_hall', 'Halle', 200, 4000),
        ('sports_hall', 'Turnhalle', 200, 7000),
        ('supermarket', 'Markt am Bach', 1000, 500),
    ]
    assert places.place_kind({'leisure': 'swimming_pool', 'sport': 'swimming'}) is None
    data = json.loads(places.encode(found, {'format': 1, 'set': 'osm'}))
    assert data['fields'] == ['kind', 'name', 'x', 'z']
    assert data['entries'][0] == ['playground', '', 3000, 9000]
    assert json.loads(places.encode([], {'format': 1}))['entries'] == []


def test_start_view_footprint_contains_target() -> None:
    for camera in START_CAMERAS:
        shape = footprint(camera)
        assert shape.contains(Point(camera.target[0], camera.target[2]))
    tiles = start_tiles([(0, 0), (0, -1), (-5, 5), (2, 5)])
    assert (0, 0) in tiles and (-5, 5) not in tiles


def test_camera_above_horizon_is_cut_at_far_plane() -> None:
    camera = Camera('flat', (0, 0, 0), 100, 0, 5, 1)
    shape = footprint(camera)
    assert shape.bounds[1] < -5000  # looks north into the distance


# ---- full CLI ------------------------------------------------------------------------------------------------------
def test_cli_writes_manifest_with_checksums(town: tuple[Path, Path], tmp_path: Path) -> None:
    osm_path, lod2_path = town
    out = tmp_path / 'out'
    (out / 'lod2').mkdir(parents=True)
    (out / 'lod2' / 'x9z9.bin').write_bytes(b'stale')
    assert build.main(['--osm', str(osm_path), '--lod2', str(lod2_path), '--out', str(out)]) == 0
    assert not (out / 'lod2' / 'x9z9.bin').exists()
    manifest = json.loads((out / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['format'] == 1 and manifest['tileSize'] == 400
    assert manifest['origin'] == {'lat': 48.1785, 'lon': 10.7625, 'x': 'east', 'z': 'south', 'unit': 'm'}
    assert manifest['dataDate'] == '2021-06-01'
    for entry in manifest['files']:
        data = (out / entry['path']).read_bytes()
        assert len(data) == entry['bytes']
        assert hashlib.sha256(data).hexdigest() == entry['sha256']
        if entry['path'].endswith('.bin'):
            assert read_header(data)[0] == entry['set'] == entry['path'].split('/')[0]
    assert manifest['sets']['lod2']['license'] == 'CC BY 4.0'
    assert manifest['sets']['osm']['license'] == 'ODbL 1.0'
    assert manifest['startView']['tiles']
    assert manifest['places'] == 'places-osm.json'
    assert json.loads((out / 'places-osm.json').read_text(encoding='utf-8'))['license'] == 'ODbL 1.0'
    listed = {e['path'] for e in manifest['files']}
    on_disk = {str(p.relative_to(out)) for p in out.rglob('*') if p.is_file() and p.name != 'manifest.json'}
    assert listed == on_disk


def test_cli_rejects_missing_input(tmp_path: Path) -> None:
    with pytest.raises(SystemExit):
        build.main(['--osm', str(tmp_path / 'none.osm'), '--lod2', str(tmp_path), '--out', str(tmp_path / 'o')])
