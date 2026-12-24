"""Places with opening hours for the filter "Orte" (pois.py, pois-osm.json) and their check report.

Every OSM file here is built with ``SyntheticOsm`` (selbst gebautes Beispiel, not taken from the real extract). The
check values on the real raw data are in ``test_check_values.py``.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import pytest

from scripts.city import build, places, pois
from scripts.city.geo import EXTENT
from scripts.city.osm import OsmData, read_osm

from .conftest import SyntheticOsm, rectangle, synthetic_town

ID, KIND, DETAIL, NAME, X, Z, ADDRESS, HOURS, CHECK, WHEELCHAIR, PHONE, WEBSITE, INDOOR, PLACE, NOTE = range(15)


def read(osm: SyntheticOsm, tmp_path: Path) -> OsmData:
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    return read_osm(path)


def run(osm: SyntheticOsm, tmp_path: Path) -> pois.Pois:
    data = read(osm, tmp_path)
    return pois.collect(data, EXTENT, places.collect(data, EXTENT))


def by_id(found: pois.Pois) -> dict[str, pois.Row]:
    return {row[ID]: row for row in found.entries}


def omitted(found: pois.Pois) -> dict[str, str]:
    return {o.id: o.reason for o in found.omitted}


# ---- kinds -------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    ('tags', 'kind'),
    [
        ({'amenity': 'restaurant'}, 'restaurant'),
        ({'amenity': 'cafe', 'shop': 'bakery'}, 'cafe'),  # first match wins
        ({'shop': 'bakery'}, 'bakery'),
        ({'amenity': 'fast_food'}, 'fast_food'),
        ({'amenity': 'ice_cream'}, 'ice_cream'),
        ({'shop': 'ice_cream'}, 'ice_cream'),
        ({'amenity': 'bar'}, 'bar'),
        ({'amenity': 'biergarten'}, 'biergarten'),
        ({'shop': 'butcher'}, 'butcher'),
        ({'shop': 'supermarket'}, 'supermarket'),
        ({'shop': 'chemist'}, 'chemist'),
        ({'shop': 'books'}, 'books'),
        ({'shop': 'florist'}, 'florist'),
        ({'shop': 'clothes'}, 'clothes'),
        ({'shop': 'doityourself'}, 'doityourself'),
        ({'amenity': 'pharmacy'}, 'pharmacy'),
        ({'healthcare': 'pharmacy'}, 'pharmacy'),
        ({'amenity': 'doctors'}, 'doctors'),
        ({'healthcare': 'doctor'}, 'doctors'),
        ({'amenity': 'dentist'}, 'dentist'),
        ({'healthcare': 'dentist'}, 'dentist'),
        ({'healthcare': 'physiotherapist'}, 'physiotherapist'),
        ({'amenity': 'bank'}, 'bank'),
        ({'amenity': 'atm'}, 'atm'),
        ({'amenity': 'post_office'}, 'post_office'),
        ({'amenity': 'post_box'}, 'post_box'),
        ({'amenity': 'parcel_locker'}, 'parcel_locker'),
        ({'amenity': 'recycling', 'recycling:glass_bottles': 'yes'}, 'glass_container'),
        ({'amenity': 'recycling', 'recycling:glass': 'yes', 'recycling:glass_bottles': 'no'}, 'glass_container'),
        ({'amenity': 'toilets'}, 'toilets'),
        ({'amenity': 'library'}, 'library'),
        ({'amenity': 'fuel', 'shop': 'car_repair'}, 'fuel'),  # a kind of the table wins over the exclusions
        ({'emergency': 'defibrillator'}, 'defibrillator'),
        ({'amenity': 'hospital'}, 'hospital'),
        ({'healthcare': 'hospital'}, 'hospital'),
    ],
)
def test_kind_table(tags: dict[str, str], kind: str) -> None:
    assert pois.poi_kind(tags) == (kind, None)


def test_any_other_shop_keeps_its_value_as_detail() -> None:
    assert pois.poi_kind({'shop': 'hairdresser'}) == ('shop', 'hairdresser')
    assert pois.poi_kind({'shop': 'shoes', 'name': 'X'}) == ('shop', 'shoes')


@pytest.mark.parametrize(
    'tags',
    [
        {'amenity': 'recycling', 'recycling:clothes': 'yes'},
        {'amenity': 'recycling', 'recycling:glass': 'no'},
        {'amenity': 'pub'},
        {'amenity': 'veterinary'},
        {'healthcare': 'alternative'},
        {'leisure': 'fitness_centre'},
        {'tourism': 'hotel'},
    ],
)
def test_not_in_the_table(tags: dict[str, str]) -> None:
    assert pois.poi_kind(tags) is None
    assert pois.excluded(tags) is None


@pytest.mark.parametrize(
    ('tags', 'reason'),
    [
        ({'office': 'lawyer'}, 'Büro (office=*)'),
        ({'office': 'company', 'shop': 'electronics'}, 'Büro (office=*)'),
        ({'craft': 'carpenter'}, 'Handwerk (craft=*)'),
        ({'craft': 'hairdresser', 'shop': 'hairdresser'}, 'Handwerk (craft=*)'),
        ({'shop': 'car'}, 'Autohaus oder Werkstatt (shop=car, car_repair, motorcycle, tyres)'),
        ({'shop': 'car_repair'}, 'Autohaus oder Werkstatt (shop=car, car_repair, motorcycle, tyres)'),
        ({'shop': 'motorcycle'}, 'Autohaus oder Werkstatt (shop=car, car_repair, motorcycle, tyres)'),
        ({'shop': 'tyres'}, 'Autohaus oder Werkstatt (shop=car, car_repair, motorcycle, tyres)'),
        ({'shop': 'funeral_directors'}, 'Bestattung (shop=funeral_directors)'),
        ({'shop': 'estate_agent'}, 'Büro (shop=estate_agent)'),
        ({'shop': 'glaziery'}, 'Handwerk (shop=glaziery)'),
        ({'shop': 'no'}, 'kein Geschäft (shop=no)'),
        ({'amenity': 'notary'}, 'Kanzlei (amenity=lawyer, notary, tax_advisor)'),
    ],
)
def test_never_on_the_map(tags: dict[str, str], reason: str) -> None:
    assert pois.poi_kind(tags) is None
    assert pois.excluded(tags) == reason


def test_groups_pharmacy_in_two() -> None:
    assert pois.GROUPS['pharmacy'] == ('health', 'emergency')
    assert pois.GROUPS['shop'] == ('shopping',)
    assert pois.GROUPS['defibrillator'] == ('emergency',)
    assert pois.GROUPS['glass_container'] == ('everyday',)
    assert set(pois.GROUPS) == {k for _g, k, _t in pois.KIND_TABLE} | {'shop'}


def test_disused_and_main_tag() -> None:
    assert pois.is_disused({'disused:shop': 'bakery', 'name': 'Alt'})
    assert pois.is_disused({'building': 'yes', 'disused:amenity': 'cafe'})
    assert not pois.is_disused({'disused:shop': 'bakery', 'shop': 'clothes'})
    assert not pois.is_disused({'shop': 'bakery'})
    assert pois.main_tag({'amenity': 'pub', 'shop': 'beverages'}) == 'shop=beverages'
    assert pois.main_tag({'tourism': 'hotel'}) == 'tourism=hotel'
    assert pois.main_tag({'name': 'x'}) == ''


# ---- selection ---------------------------------------------------------------------------------------------------
def test_selection_and_reasons(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    cafe = osm.node(10, 10, {'amenity': 'cafe', 'name': 'Café Test'})
    unnamed_cafe = osm.node(12, 10, {'amenity': 'cafe', 'opening_hours': 'Mo 08:00-12:00'})
    box = osm.node(14, 10, {'amenity': 'post_box'})
    aed = osm.node(16, 10, {'emergency': 'defibrillator'})
    closed = osm.node(18, 10, {'disused:shop': 'bakery', 'name': 'Alte Bäckerei', 'opening_hours': 'Mo 08:00-12:00'})
    lawyer = osm.node(20, 10, {'office': 'lawyer', 'name': 'Kanzlei'})
    pub = osm.node(22, 10, {'amenity': 'pub', 'name': 'Kneipe'})
    hotel = osm.node(24, 10, {'tourism': 'hotel', 'opening_hours': '24/7'})
    osm.node(26, 10, {'amenity': 'bench'})
    osm.node(28, 10, {'amenity': 'waste_basket'})
    osm.way(rectangle(30, 30, 40, 40), {'amenity': 'parking'}, True)
    far = osm.node(5000, 10, {'amenity': 'cafe', 'name': 'Weit weg'})
    far_bench = osm.node(5000, 12, {'amenity': 'bench'})
    found = run(osm, tmp_path)
    rows = by_id(found)
    assert set(rows) == {f'n{cafe}', f'n{box}', f'n{aed}'}
    assert rows[f'n{box}'][NAME] == '' and rows[f'n{aed}'][NAME] == ''
    assert omitted(found) == {
        f'n{unnamed_cafe}': pois.NO_NAME,
        f'n{closed}': pois.DISUSED,
        f'n{lawyer}': 'nie auf der Karte: Büro (office=*)',
        f'n{pub}': pois.UNLISTED,
        f'n{hotel}': pois.UNLISTED,
        f'n{far}': pois.OUTSIDE,
    }
    assert f'n{far_bench}' not in omitted(found)
    assert dict(found.unlisted) == {'amenity=pub': 1, 'tourism=hotel': 1}
    # nothing of the closed bakery is copied
    assert 'Alte Bäckerei' not in pois.encode(found, {}).decode()


def test_positions_of_node_way_and_relation(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    node = osm.node(10.04, -20.06, {'shop': 'books', 'name': 'Buch'})
    way = osm.way(rectangle(100, 100, 110, 120), {'shop': 'florist', 'name': 'Blume'}, True)
    outer = osm.way(rectangle(200, 200, 260, 240), {}, True)
    inner = osm.way(rectangle(220, 210, 230, 220), {}, True)
    relation = osm.relation(
        [('way', outer, 'outer'), ('way', inner, 'inner')],
        {'type': 'multipolygon', 'amenity': 'hospital', 'building': 'hospital', 'name': 'Klinik'},
    )
    empty = osm.relation([('way', '999999', 'outer')], {'type': 'multipolygon', 'amenity': 'hospital', 'name': 'Leer'})
    found = run(osm, tmp_path)
    rows = by_id(found)
    assert rows[f'n{node}'][X:Z + 1] == (100, -201)
    assert rows[f'w{way}'][X:Z + 1] == (1050, 1100)
    assert rows[f'r{relation}'][X:Z + 1] == (2300, 2200)
    assert rows[f'r{relation}'][INDOOR] == 1  # a building relation
    assert omitted(found)[f'r{empty}'] == pois.NO_POSITION


def test_fields(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    full = osm.node(
        10,
        10,
        {
            'amenity': 'doctors',
            'name': ' Praxis Test ',
            'addr:street': 'Hauptstraße',
            'addr:housenumber': '3a',
            'opening_hours': ' Mo-Fr 08:00-12:00 ',
            'check_date:opening_hours': '2026-01-02',
            'check_date': '2020-01-01',
            'wheelchair': 'limited',
            'phone': '+49 8232 1; +49 8232 2',
            'website': 'https://praxis.example',
            'operator': 'Dr. Person',
            'email': 'a@example.org',
            'contact:email': 'b@example.org',
        },
    )
    contact = osm.node(
        12,
        10,
        {
            'shop': 'clothes',
            'name': 'Mode',
            'addr:street': 'Nur Straße',
            'check_date': '2020-01-01',
            'wheelchair': 'designated',
            'contact:phone': '+49 8232 3',
            'contact:website': 'http://mode.example',
        },
    )
    bad_site = osm.node(14, 10, {'shop': 'chemist', 'name': 'Drogerie', 'website': 'www.drogerie.example', 'indoor': 'yes'})
    other_site = osm.node(16, 10, {'shop': 'books', 'name': 'B', 'contact:website': 'ftp://b.example', 'location': 'indoor'})
    rows = by_id(run(osm, tmp_path))
    row = rows[f'n{full}']
    assert row[DETAIL] is None and row[NAME] == ' Praxis Test '  # the name as mapped
    assert row[ADDRESS] == 'Hauptstraße 3a'
    assert row[HOURS] == 'Mo-Fr 08:00-12:00'
    assert row[CHECK] == '2026-01-02'
    assert row[WHEELCHAIR] == 'limited'
    assert row[PHONE] == '+49 8232 1'
    assert row[WEBSITE] == 'https://praxis.example'
    assert row[INDOOR] == 0 and row[PLACE] is None and row[NOTE] is None
    row = rows[f'n{contact}']
    assert row[ADDRESS] is None  # a street without number is no address
    assert row[HOURS] is None and row[CHECK] == '2020-01-01'
    assert row[WHEELCHAIR] is None
    assert row[PHONE] == '+49 8232 3' and row[WEBSITE] == 'http://mode.example'
    assert rows[f'n{bad_site}'][WEBSITE] is None and rows[f'n{bad_site}'][INDOOR] == 1
    assert rows[f'n{other_site}'][WEBSITE] is None and rows[f'n{other_site}'][INDOOR] == 1
    assert rows[f'n{other_site}'][PHONE] is None and rows[f'n{other_site}'][CHECK] is None
    text = pois.encode(run(osm, tmp_path), {}).decode()
    for secret in ('Dr. Person', 'example.org'):
        assert secret not in text


def test_note_only_for_defibrillators() -> None:
    assert pois.note('defibrillator', {'defibrillator:location': 'Eingang', 'description': 'D'}) == 'Eingang'
    assert pois.note('defibrillator', {'defibrillator:location:de': 'In der Bank', 'description': 'D'}) == 'In der Bank'
    assert pois.note('defibrillator', {'description': 'Am Rathaus'}) == 'Am Rathaus'
    assert pois.note('defibrillator', {}) is None
    assert pois.note('cafe', {'description': 'Am Rathaus'}) is None


def test_inside_a_building_address_and_indoor(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.way(rectangle(0, 0, 50, 50), {'building': 'retail', 'addr:street': 'Marktplatz', 'addr:housenumber': '1'}, True)
    osm.way(rectangle(10, 10, 20, 20), {'building': 'yes'}, True)  # smaller, without address: the next one counts
    inside = osm.node(15, 15, {'shop': 'shoes', 'name': 'Schuhe'})
    own = osm.node(30, 30, {'shop': 'shoes', 'name': 'Andere', 'addr:street': 'Gasse', 'addr:housenumber': '2'})
    wall = osm.node(40, 40, {'emergency': 'defibrillator', 'indoor': 'no', 'description': 'Außenwand'})
    outside = osm.node(80, 80, {'shop': 'shoes', 'name': 'Draußen'})
    open_way = osm.way([(100, 100), (120, 100), (120, 120)], {'building': 'yes'})
    beside = osm.node(110, 101, {'shop': 'tea', 'name': 'Tee'})
    rows = by_id(run(osm, tmp_path))
    assert rows[f'n{inside}'][ADDRESS] == 'Marktplatz 1' and rows[f'n{inside}'][INDOOR] == 1
    assert rows[f'n{own}'][ADDRESS] == 'Gasse 2' and rows[f'n{own}'][INDOOR] == 1
    assert rows[f'n{wall}'][INDOOR] == 0 and rows[f'n{wall}'][NOTE] == 'Außenwand'
    assert rows[f'n{wall}'][ADDRESS] == 'Marktplatz 1'
    assert rows[f'n{outside}'][ADDRESS] is None and rows[f'n{outside}'][INDOOR] == 0
    assert rows[f'n{beside}'][INDOOR] == 0 and open_way  # an open way is no outline


def test_hole_of_a_building_relation_is_outside(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    outer = osm.way(rectangle(0, 0, 60, 60), {}, True)
    inner = osm.way(rectangle(20, 20, 40, 40), {}, True)
    osm.relation([('way', outer, 'outer'), ('way', inner, 'inner'), ('node', '1', '')], {'type': 'multipolygon', 'building': 'yes'})
    osm.relation([('way', '424242', 'outer')], {'type': 'multipolygon', 'building': 'yes'})
    in_hole = osm.node(30, 30, {'amenity': 'atm'})
    in_ring = osm.node(10, 10, {'amenity': 'atm'})
    rows = by_id(run(osm, tmp_path))
    assert rows[f'n{in_hole}'][INDOOR] == 0
    assert rows[f'n{in_ring}'][INDOOR] == 1


def test_supermarket_points_to_its_sign(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.way(rectangle(0, 0, 40, 30), {'shop': 'supermarket', 'name': 'Markt', 'building': 'retail'}, True)
    osm.node(1000, 0, {'shop': 'supermarket', 'name': 'Markt'})  # a second sign far away
    osm.node(-500, 0, {'leisure': 'playground'})
    near = osm.node(120, 15, {'shop': 'supermarket', 'name': 'Markt'})  # no sign of its own: merged with the first
    far = osm.node(400, 15, {'shop': 'supermarket', 'name': 'Markt Zwei'})
    data = read(osm, tmp_path)
    signs = places.collect(data, EXTENT)
    rows = by_id(pois.collect(data, EXTENT, signs))
    first = signs.index(next(s for s in signs if s[0] == 'supermarket' and s[2] < 5000))
    assert rows[f'n{near}'][PLACE] == first
    assert rows[f'n{far}'][PLACE] == signs.index(next(s for s in signs if s[1] == 'Markt Zwei'))
    assert rows[f'n{far}'][PLACE] is not None
    assert pois.place_index('supermarket', 'Markt', 0, 0, []) is None
    assert pois.place_index('supermarket', 'Markt', 0, 0, [('supermarket', 'Markt', 1501, 0)]) is None
    assert pois.place_index('supermarket', 'Markt', 0, 0, [('supermarket', 'Markt', 1500, 0)]) == 0
    assert pois.place_index('supermarket', 'Anders', 0, 0, [('supermarket', 'Markt', 0, 0)]) is None
    assert pois.place_index('bakery', 'Markt', 0, 0, [('supermarket', 'Markt', 0, 0)]) is None


# ---- merges ------------------------------------------------------------------------------------------------------
def test_node_in_building_of_same_name_and_group_is_one_entry(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    building = osm.way(
        rectangle(0, 0, 30, 30),
        {
            'building': 'retail',
            'shop': 'bakery',
            'name': 'Bäckerei',
            'opening_hours': 'Mo 06:00-12:00',
            'phone': '+49 1',
            'addr:street': 'Weg',
            'addr:housenumber': '4',
        },
        True,
    )
    node = osm.node(10, 10, {'amenity': 'cafe', 'name': 'Bäckerei', 'opening_hours': 'Mo 07:00-11:00'})
    other_name = osm.way(rectangle(100, 0, 130, 30), {'building': 'yes', 'shop': 'clothes', 'name': 'Mode A'}, True)
    in_other = osm.node(110, 10, {'shop': 'shoes', 'name': 'Mode B'})
    other_group = osm.way(rectangle(200, 0, 230, 30), {'building': 'yes', 'amenity': 'bank', 'name': 'Haus'}, True)
    in_group = osm.node(210, 10, {'shop': 'books', 'name': 'Haus'})
    unnamed = osm.way(rectangle(300, 0, 330, 30), {'building': 'yes', 'amenity': 'toilets'}, True)
    in_unnamed = osm.node(310, 10, {'amenity': 'atm'})
    found = run(osm, tmp_path)
    rows = by_id(found)
    assert f'w{building}' not in rows
    row = rows[f'n{node}']
    assert row[KIND] == 'cafe' and row[X:Z + 1] == (100, 100)
    assert row[HOURS] == 'Mo 07:00-11:00'  # node tags win
    assert row[PHONE] == '+49 1' and row[ADDRESS] == 'Weg 4'  # filled from the building
    assert row[INDOOR] == 1
    assert found.merges == [pois.Merge(f'n{node}', f'w{building}', 'Bäckerei', 'cafe')]
    assert {f'w{other_name}', f'n{in_other}', f'w{other_group}', f'n{in_group}', f'w{unnamed}', f'n{in_unnamed}'} <= set(rows)
    assert rows[f'w{other_group}'][INDOOR] == 1


def test_pharmacy_merges_with_an_emergency_building() -> None:
    assert set(pois.GROUPS['pharmacy']) & set(pois.GROUPS['hospital'])


# ---- file and report ---------------------------------------------------------------------------------------------
def test_sorted_encoded_and_deterministic(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(30, 0, {'shop': 'bakery', 'name': 'B'})
    osm.node(20, 0, {'shop': 'bakery', 'name': 'B'})
    osm.node(10, 0, {'shop': 'bakery', 'name': 'A'})
    osm.node(0, 0, {'amenity': 'atm'})
    osm.node(5, 0, {'shop': 'tea', 'name': 'Tee', 'opening_hours': '24/7'})
    found = run(osm, tmp_path)
    assert [(r[KIND], r[NAME], r[X]) for r in found.entries] == [
        ('atm', '', 0),
        ('bakery', 'A', 100),
        ('bakery', 'B', 200),
        ('bakery', 'B', 300),
        ('shop', 'Tee', 50),
    ]
    data = pois.encode(found, {'format': 1, 'set': 'osm'})
    assert data == pois.encode(run(osm, tmp_path), {'format': 1, 'set': 'osm'})
    parsed = json.loads(data)
    assert parsed['fields'] == list(pois.POI_FIELDS) and parsed['set'] == 'osm'
    assert parsed['entries'][-1][DETAIL] == 'tea' and parsed['entries'][-1][HOURS] == '24/7'
    assert data.decode().count('\n[') == 5  # one entry per line
    assert json.loads(pois.encode(pois.Pois(), {'format': 1}))['entries'] == []


def test_report(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.way(rectangle(0, 0, 30, 30), {'building': 'yes', 'amenity': 'pharmacy', 'name': 'Apotheke'}, True)
    osm.node(10, 10, {'healthcare': 'pharmacy', 'name': 'Apotheke'})
    osm.node(50, 0, {'shop': 'hairdresser', 'name': 'Salon'})
    osm.node(60, 0, {'amenity': 'pub', 'name': 'Kneipe | Bar'})
    osm.node(62, 0, {'amenity': 'pub', 'name': 'Zweite'})
    osm.node(70, 0, {'disused:shop': 'yes'})
    osm.node(80, 0, {'craft': 'roofer', 'name': 'Dach'})
    text = pois.report(run(osm, tmp_path), '2026-12-22')
    assert text.startswith('# Prüfbericht der Orte (pois-osm.json)')
    assert 'vom 2026-12-22. 2 Einträge, 4 ausgelassen, 1 zusammengeführt.' in text
    assert '| Gesundheit (`health`) | 1 |' in text and '| Notfall (`emergency`) | 1 |' in text
    assert '| Einkaufen (`shopping`) | 1 |' in text and '| Alltag (`everyday`) | 0 |' in text
    assert '| `pharmacy` | health, emergency | 1 |' in text
    assert 'nach `shop=*`: hairdresser 1.' in text
    assert ': Apotheke (`pharmacy`)' in text
    assert 'Kneipe \\| Bar | nicht in der Tabelle' in text
    assert '| – | geschlossen (nur disused:*) |' in text
    assert 'Dach | nie auf der Karte: Handwerk (craft=*)' in text
    assert '- `amenity=pub`: 2' in text
    empty = pois.report(pois.Pois(), '')
    assert 'unbekannten Datum' in empty and empty.count('- keine') == 2


def test_cli_writes_file_manifest_and_report(tmp_path: Path) -> None:
    osm_path, lod2_path = synthetic_town(tmp_path)
    out, report = tmp_path / 'out', tmp_path / 'var' / 'pois-report.md'
    args = ['--osm', str(osm_path), '--lod2', str(lod2_path), '--out', str(out), '--pois-report', str(report)]
    assert build.main(args) == 0
    manifest = json.loads((out / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['pois'] == 'pois-osm.json'
    assert any(f['path'] == 'pois-osm.json' and f['set'] == 'osm' for f in manifest['files'])
    data = json.loads((out / 'pois-osm.json').read_text(encoding='utf-8'))
    assert data['license'] == 'ODbL 1.0' and data['set'] == 'osm'
    assert 'Öffnungszeiten' in data['modified'] and data['fields'] == list(pois.POI_FIELDS)
    assert report.read_text(encoding='utf-8').startswith('# Prüfbericht der Orte')
    assert build.main(args[:6]) == 0  # without --pois-report


def test_assemble_without_osm_writes_an_empty_file(tmp_path: Path) -> None:
    osm_path, lod2_path = synthetic_town(tmp_path)
    full = build.build(osm_path, lod2_path)
    assert full.scene is not None and full.pois is not None
    bare = build.assemble(full.scene, EXTENT, {'name': 'map.osm'}, [])
    assert bare.pois == pois.Pois()
    data = next(f.data for f in bare.files if f.path == build.POIS_FILE)
    assert json.loads(data)['entries'] == [] and len(gzip.compress(data)) < 1000
