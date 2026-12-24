"""Bus stops: OSM stops (stops.py), lines from the timetable (gtfs.py), join and check report (busreport.py).

The OSM files are built with ``SyntheticOsm`` and the timetable is ``fixtures/gtfs`` (both selbst gebaute Beispiele).
The tests against the real raw data are at the end and are skipped without ``data/raw``.
"""

from __future__ import annotations

import json
import zipfile
from datetime import date
from pathlib import Path

import pytest

from scripts.city import build, busreport, gtfs, stops
from scripts.city.geo import EXTENT
from scripts.city.osm import read_osm

from .conftest import SyntheticOsm, raw_dir, synthetic_town

FIXTURE = Path(__file__).parent / 'fixtures' / 'gtfs'
OSM_RAW = raw_dir() / 'map.osm'
GTFS_RAW = raw_dir() / 'avv' / 'GTFS_AVV.zip'
LOD2_RAW = raw_dir() / 'schwabmuenchen-lod2.zip'

BUS = {'bus': 'yes', 'public_transport': 'platform', 'highway': 'bus_stop'}
STOP = {'bus': 'yes', 'public_transport': 'stop_position'}


def platform(name: str, ifopt: str = '', **tags: str) -> dict[str, str]:
    return {**BUS, 'name': name, **({'ref:IFOPT': ifopt} if ifopt else {}), **tags}


def position(name: str, ifopt: str = '') -> dict[str, str]:
    return {**STOP, 'name': name, **({'ref:IFOPT': ifopt} if ifopt else {})}


def read(osm: SyntheticOsm, tmp_path: Path) -> stops.OsmStops:
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    return stops.collect(read_osm(path), EXTENT)


def by_name(found: stops.OsmStops) -> dict[str, stops.Stop]:
    return {s.name: s for s in found.stops}


# ---- OpenStreetMap ---------------------------------------------------------------------------------------------
def test_short_names() -> None:
    assert stops.short_name('Schwabmünchen Krankenhaus') == 'Krankenhaus'
    assert stops.short_name('Schwabmünchen, Strickerweg') == 'Strickerweg'
    assert stops.short_name('Hiltenfingen Kellerwirtschaft') == 'Hiltenfingen Kellerwirtschaft'
    assert stops.short_name('Schwabmünchen Schulzentrum (K)') == 'Schulzentrum'
    assert stops.stop_number('de:09772:7203:0:A;de:09772:7203:0:B') == 'de:09772:7203'
    assert stops.stop_number('7203') == ''


def test_platforms_of_one_stop_make_one_sign_at_their_mean(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(-1156, 350, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A', shelter='yes', bench='yes'))
    osm.node(-1162, 336, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:B', shelter='yes', bench='yes'))
    # Die Haltestellenposition auf der Fahrbahn zählt nicht, solange es Steige gibt
    osm.node(-1100, 343, position('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A;de:09772:7203:0:B'))
    # Ohne Steig: Ersatz durch die Haltestellenpositionen
    osm.node(-153, -281, position('Schwabmünchen Festplatz', 'de:09772:7220:0:A'))
    osm.node(-139, -285, position('Schwabmünchen Festplatz', 'de:09772:7220:0:B'))
    found = by_name(read(osm, tmp_path))
    assert sorted(found) == ['Festplatz', 'Krankenhaus']
    hospital = found['Krankenhaus']
    assert hospital.id == 'de:09772:7203'
    assert (round(hospital.x, 1), round(hospital.z, 1)) == (-1159.0, 343.0)
    assert len(hospital.elements) == 3
    assert (hospital.shelter, hospital.bench) == ('yes', 'yes')
    assert (round(found['Festplatz'].x, 1), round(found['Festplatz'].z, 1)) == (-146.0, -283.0)
    assert (found['Festplatz'].shelter, found['Festplatz'].bench) == (None, None)


def test_school_centre_platforms_without_number_and_the_typo_join(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(411, -697, platform('Schwabmünchen Schulzentrum (F)', 'de:09772:7211:0:B', route_ref='707'))
    for k, letter in enumerate('ABCDEG'):
        osm.node(249 + 30 * k, -681, platform(f'Schwabmünchen Schulzentrum ({letter})', route_ref=str(700 + k)))
    osm.node(460, -671, platform('Schwabmünchen Schulzentrum (K)', route_ref='Bedarfsverkehre'))
    osm.node(-574, -1711, platform('Schwabmünchen Osram', 'de:09772:7205:0:B'))
    osm.node(-629, -1634, platform('Schwabmünchen Osram', 'de:09772:7205:0:A'))
    osm.node(-623, -1632, position('Schwabmünchen Osram sss', 'de:09772:7205:0:A'))
    # Gleicher Name weit weg und ohne Nummer: eine eigene Haltestelle
    osm.node(-2000, 1500, platform('Schwabmünchen Schulzentrum'))
    found = read(osm, tmp_path)
    names = [(s.name, s.id, len(s.elements)) for s in found.stops]
    assert names == [
        ('Osram', 'de:09772:7205', 3),
        ('Schulzentrum', 'de:09772:7211', 8),
        ('Schulzentrum', 'name:Schulzentrum', 1),
    ]
    school = found.stops[1]
    assert school.osm_lines == ['700', '701', '702', '703', '704', '705', '707', 'Bedarfsverkehre']


def test_unnamed_platform_is_left_out(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(-307, 190, {'public_transport': 'platform', 'shelter': 'no'})
    osm.node(-343, 222, platform('Schwabmünchen, Landwirtschaftsschule', 'de:09772:7213:0:B'))
    found = read(osm, tmp_path)
    assert [s.name for s in found.stops] == ['Landwirtschaftsschule']
    assert [(round(e.x), round(e.z)) for e in found.unnamed] == [(-307, 190)]


def test_far_platform_stays_out_of_the_mean(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(-333, -253, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:Nord'))
    osm.node(-340, -212, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:West'))
    osm.way([(-335, -165), (-327, -173)], {**platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:Sued'), 'highway': 'platform'})
    far = osm.node(-368, -453, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:B', shelter='yes'))
    stop = read(osm, tmp_path).stops[0]
    assert [e.osm for e in stop.outliers] == [f'node/{far}']
    assert (round(stop.x), round(stop.z)) == (-335, -211)
    # Wartehäuschen nur am fernen Steig: nicht an jedem Steig
    assert stop.shelter == 'some'


def test_railway_platforms_are_no_bus_stops(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.way([(380, 0), (420, 0)], {'public_transport': 'platform', 'railway': 'platform', 'train': 'yes', 'ref:IFOPT': 'de:09772:7200:11:1'})
    osm.node(390, 10, {**position('Schwabmünchen', 'de:09772:7200:11:1'), 'train': 'yes'})
    assert read(osm, tmp_path).stops == []


@pytest.mark.parametrize(
    ('values', 'expected'),
    [(['yes', 'yes'], 'yes'), (['yes', None], 'some'), (['no', 'no'], 'no'), (['no', None], None), ([None], None)],
)
def test_shelter_as_mapped(values: list[str | None], expected: str | None, tmp_path: Path) -> None:
    osm = SyntheticOsm()
    for k, value in enumerate(values):
        osm.node(-560 + 20 * k, 150, platform('Schwabmünchen Mindelheimer Straße', f'de:09772:7204:0:{"AB"[k]}', **({'shelter': value} if value else {})))
    assert read(osm, tmp_path).stops[0].shelter == expected


@pytest.mark.parametrize(
    ('values', 'expected'),
    [(['yes', 'yes'], 'yes'), (['yes', None], None), (['limited', 'no'], None), (['no', 'no'], 'no'), (['maybe'], None)],
)
def test_wheelchair_only_when_unambiguous(values: list[str | None], expected: str | None, tmp_path: Path) -> None:
    osm = SyntheticOsm()
    for k, value in enumerate(values):
        osm.node(380 + 10 * k, 0, platform('Schwabmünchen Bahnhof', f'de:09772:7200:31:{"ae"[k]}', **({'wheelchair': value} if value else {})))
    assert read(osm, tmp_path).stops[0].wheelchair == expected


def test_osm_lines_from_relations(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    a = osm.node(-1156, 350, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A'))
    osm.relation([('node', a, 'platform')], {'type': 'route', 'route': 'bus', 'ref': '704', 'name': 'AVV-Regionalbus 704'})
    osm.relation([('node', a, 'platform')], {'type': 'route', 'route': 'bus', 'ref': '709', 'name': 'Rufbus 709: A => B'})
    osm.relation([('node', a, 'platform')], {'type': 'route', 'route': 'train', 'ref': 'RE 7'})
    assert read(osm, tmp_path).stops[0].osm_lines == ['704', 'Rufbus 709']


def test_stops_outside_the_extent_are_dropped(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(148, -2823, position('Mittelstetten Kirche', 'de:09772:7261:0:A'))
    assert read(osm, tmp_path).stops == []


def test_encode_osm_stops(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(-1156, 350, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A', shelter='yes', bench='no'))
    data = json.loads(stops.encode(read(osm, tmp_path).stops, {'format': 1, 'set': 'osm'}))
    assert data['fields'] == ['id', 'name', 'x', 'z', 'shelter', 'bench', 'wheelchair']
    assert data['entries'] == [['de:09772:7203', 'Krankenhaus', -11560, 3500, 'yes', 'no', None]]


# ---- Fahrplan --------------------------------------------------------------------------------------------------
@pytest.fixture(scope='module')
def feed() -> gtfs.Feed:
    return gtfs.read_feed(FIXTURE)


def test_calendar_with_exceptions(feed: gtfs.Feed) -> None:
    assert len(feed.services['T0']) == 65
    assert len(feed.services['T0+ss']) == 60
    assert date(2025, 11, 5) not in feed.services['T0+ss']
    assert date(2025, 12, 14) in feed.services['T2']
    assert gtfs.validity(feed) == (date(2025, 9, 15), date(2025, 12, 14))
    assert gtfs.validity(gtfs.Feed()) is None


def test_expired_timetable() -> None:
    valid = (date(2025, 9, 15), date(2025, 12, 14))
    assert not gtfs.expired(valid, date(2025, 12, 14))
    assert gtfs.expired(valid, date(2025, 12, 15))
    assert gtfs.expired(None, date(2025, 1, 1))


def zipped_fixture(tmp_path: Path) -> Path:
    archive = tmp_path / 'GTFS_AVV.zip'
    with zipfile.ZipFile(archive, 'w') as out:
        for path in sorted(FIXTURE.glob('*.txt')):
            out.write(path, path.name)
    return archive


def test_feed_from_zip_matches_directory(feed: gtfs.Feed, tmp_path: Path) -> None:
    archive = zipped_fixture(tmp_path)
    zipped = gtfs.read_feed(archive)
    assert zipped.services == feed.services
    assert zipped.times == feed.times
    # Abfahrten bleiben erhalten, in Reihenfolge der Haltestellen (für spätere Abfahrtszeiten)
    assert [s.departure for s in feed.times['t5']] == ['12:55:00', '13:00:00', '13:30:00']


def test_lines_per_stop(feed: gtfs.Feed) -> None:
    lines = gtfs.lines_by_stop(feed)
    assert lines['de:09772:7203'] == [
        gtfs.Line('702', ('Gennach',), True),
        # Häufigstes Ziel zuerst: 65 Werktage zum Bahnhof, 14 Samstage nach Gessertshausen
        gtfs.Line('704', ('Schwabmünchen Bahnhof', 'Gessertshausen Bahnhof'), False),
    ]
    assert lines['de:09772:7200'] == [
        gtfs.Line('702', ('Gennach',), True),
        gtfs.Line('704', ('Gessertshausen Bahnhof',), False),
        gtfs.Line('799', ('Augsburg Hauptbahnhof',), False),
    ]
    # Nur Ausstieg (pickup_type 1) und Endhalt zählen nicht
    assert 'de:09772:7299' not in lines


def test_at_most_two_destinations(feed: gtfs.Feed) -> None:
    extra = gtfs.Feed(feed.stops, feed.routes, dict(feed.trips), dict(feed.times), feed.services)
    for k, headsign in enumerate(['Bobingen, Bahnhof', 'Graben, Ost']):
        extra.trips[f'x{k}'] = gtfs.Trip(f'x{k}', 'r704', 'T2', headsign)
        extra.times[f'x{k}'] = feed.times['t1']
    assert gtfs.lines_by_stop(extra)['de:09772:7203'][1].to == ('Schwabmünchen Bahnhof', 'Bobingen Bahnhof')


def test_names_written_out() -> None:
    assert gtfs.place_name('Augsburg, Hbf') == 'Augsburg Hauptbahnhof'
    assert gtfs.place_name('Unterm., Discothek PM') == 'Untermeitingen Discothek PM'
    assert gtfs.place_name('Langerringen, Schwabmühlh.Str.') == 'Langerringen Schwabmühlhauser Straße'
    assert gtfs.place_name('Klosterlechfeld, Otto-Wanner-Str.') == 'Klosterlechfeld Otto-Wanner-Straße'
    assert gtfs.place_name('Haunstetten, Inninger Str. P+R') == 'Haunstetten Inninger Straße P+R'
    assert gtfs.stop_name('Schwabmünchen, Taubentalstr. A') == 'Taubentalstraße'
    assert gtfs.stop_name('Schwabm., Bahnhof 31 B') == 'Bahnhof'
    assert gtfs.stop_name('Schwabm., Altes Rath. Sued') == 'Altes Rathaus'
    assert gtfs.stop_name('Schwabmünchen, Nebelhornstraße E2') == 'Nebelhornstraße'
    assert gtfs.stop_name('Hiltenfingen, Kellerwirtschaft A') == 'Hiltenfingen Kellerwirtschaft'
    assert gtfs.is_school_only('T0+ss#3') and not gtfs.is_school_only('T0+sf')


def test_avv_stops_inside_the_extent(feed: gtfs.Feed) -> None:
    found = gtfs.collect(feed, EXTENT)
    assert [(s.id, s.name, len(s.points)) for s in found] == [
        ('de:09772:7200', 'Bahnhof', 1),
        ('de:09772:7203', 'Krankenhaus', 2),
        ('de:09772:7299', 'Teststraße', 1),
    ]
    assert found[2].lines == []
    data = json.loads(gtfs.encode(found, gtfs.validity(feed), {'format': 1, 'set': 'avv'}))
    assert (data['validFrom'], data['validTo']) == ('2025-09-15', '2025-12-14')
    assert data['lineFields'] == ['ref', 'to', 'schoolOnly']
    assert data['entries'][1][4] == [['702', ['Gennach'], 1], ['704', ['Schwabmünchen Bahnhof', 'Gessertshausen Bahnhof'], 0]]
    assert json.loads(gtfs.encode([], None, {}))['validTo'] is None


# ---- Verbinden, Schilder, Prüfbericht ------------------------------------------------------------------------------
def stop_town(tmp_path: Path) -> stops.OsmStops:
    osm = SyntheticOsm()
    osm.node(-1156, 350, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A', shelter='yes'))
    osm.node(-1162, 336, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:B', shelter='yes'))
    osm.node(386, -5, platform('Schwabmünchen Bahnhof', 'de:09772:7200:31:a'))
    osm.node(-1537, 827, platform('Schwabmünchen Lerchenstraße', 'de:09772:7219:0:A'))
    # Ohne Nummer: über Namen und Abstand zur Teststraße des Fahrplans
    osm.node(-551, 157, platform('Schwabmünchen Teststraße'))
    osm.node(-368, 400, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:B'))
    osm.node(-368, 100, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:A'))
    osm.node(-360, 110, platform('Schwabmünchen Altes Rathaus', 'de:09772:7201:0:C'))
    osm.node(-307, 190, {'public_transport': 'platform'})
    return read(osm, tmp_path)


def test_join_by_number_and_by_name(feed: gtfs.Feed, tmp_path: Path) -> None:
    osm = stop_town(tmp_path)
    avv = gtfs.collect(feed, EXTENT)
    linked = busreport.link(osm.stops, avv)
    assert {k: v.id for k, v in linked.items()} == {
        'de:09772:7200': 'de:09772:7200',
        'de:09772:7203': 'de:09772:7203',
        'name:Teststraße': 'de:09772:7299',
    }
    assert avv[2].osm == 'name:Teststraße'
    # Zu weit weg (über 60 m) verbindet der Name nicht
    far = gtfs.collect(feed, EXTENT)
    far[2].x += 100
    assert 'name:Teststraße' not in busreport.link(osm.stops, far)


def test_far_platform_confirmed_by_the_timetable_counts_again(feed: gtfs.Feed, tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.node(-1000, 600, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:X'))
    osm.node(-1010, 600, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:Y'))
    # Steig A liegt weit weg, aber genau dort, wo ihn der Fahrplan führt
    gtfs_a = feed.stops['de:09772:7203:0:A']
    far = osm.node(gtfs_a.x + 3, gtfs_a.z, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A'))
    # Steig B weit weg und nicht dort, wo der Fahrplan ihn führt: bleibt draußen
    wrong = osm.node(-1300, 900, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:B'))
    stop = read(osm, tmp_path).stops[0]
    assert sorted(e.osm for e in stop.outliers) == sorted([f'node/{far}', f'node/{wrong}'])
    busreport.confirm([stop], gtfs.collect(feed, EXTENT))
    assert [e.osm for e in stop.confirmed] == [f'node/{far}']
    assert [e.osm for e in stop.outliers] == [f'node/{wrong}']
    assert round(stop.x, 1) == round((-1000 - 1010 + gtfs_a.x + 3) / 3, 1)
    assert round(stop.z, 1) == round((600 + 600 + gtfs_a.z) / 3, 1)


def test_stop_without_line_gets_no_sign(feed: gtfs.Feed, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    osm = stop_town(tmp_path)
    linked = busreport.link(osm.stops, gtfs.collect(feed, EXTENT))
    assert [s.name for s in busreport.with_sign(osm.stops, linked)] == ['Bahnhof', 'Krankenhaus']
    monkeypatch.setattr(busreport, 'CONFIRMED_WITHOUT_LINES', frozenset({'de:09772:7219'}))
    assert [s.name for s in busreport.with_sign(osm.stops, linked)] == ['Bahnhof', 'Krankenhaus', 'Lerchenstraße']


def test_without_timetable_every_stop_gets_a_sign(tmp_path: Path) -> None:
    osm = stop_town(tmp_path)
    assert busreport.with_sign(osm.stops, None) == osm.stops


def test_check_report(feed: gtfs.Feed, tmp_path: Path) -> None:
    osm = stop_town(tmp_path)
    avv = gtfs.collect(feed, EXTENT)
    text = busreport.report(osm, avv, feed, gtfs.validity(feed), date(2026, 12, 24))
    assert 'Fahrplan gültig vom 2025-09-15 bis 2025-12-14: **abgelaufen** am 2026-12-24.' in text
    assert '| Krankenhaus | de:09772:7203 | ja | (-1159, 343) | 702 (Schultage) → Gennach, 704 → Schwabmünchen Bahnhof / Gessertshausen Bahnhof | keine |' in text
    assert '| Teststraße | name:Teststraße (über Namen: de:09772:7299) | **nein** |' in text
    assert '- Lerchenstraße (de:09772:7219), OSM-Linien: keine' in text
    assert '- Altes Rathaus (de:09772:7201), OSM-Linien: keine' in text
    assert '„Schwabmünchen Altes Rathaus“ (de:09772:7201:0:B) bei (-368, 400)' in text
    assert 'im Fahrplan kein Steig mit dieser Nummer' in text
    assert '## Nur im Fahrplan' in text and '- keine' in text
    assert '- Augsburg, Hbf → Augsburg Hauptbahnhof' in text
    assert 'bei (-307, 190)' in text
    assert 'gültig' in busreport.report(osm, avv, feed, gtfs.validity(feed), date(2025, 10, 1)).split('\n')[4]
    assert '**Fahrplan ohne Verkehrstage.**' in busreport.report(osm, avv, feed, None, date(2025, 10, 1))


def test_check_report_without_timetable(tmp_path: Path) -> None:
    text = busreport.report(stop_town(tmp_path), None, None, None, date(2026, 12, 24))
    assert '**Fahrplan fehlt**' in text
    assert '| Lerchenstraße | de:09772:7219 | ja |' in text


def test_cli_with_and_without_timetable(tmp_path: Path) -> None:
    _, lod2 = synthetic_town(tmp_path)
    osm_path = tmp_path / 'map.osm'
    osm = SyntheticOsm()
    osm.node(-1156, 350, platform('Schwabmünchen Krankenhaus', 'de:09772:7203:0:A'))
    osm.node(-1537, 827, platform('Schwabmünchen Lerchenstraße', 'de:09772:7219:0:A'))
    osm_path.write_text(osm.xml(), encoding='utf-8')
    out = tmp_path / 'out'
    report = tmp_path / 'report.md'
    args = ['--osm', str(osm_path), '--lod2', str(lod2), '--out', str(out)]
    assert build.main([*args, '--gtfs', str(zipped_fixture(tmp_path)), '--report', str(report), '--today', '2026-12-24']) == 0
    manifest = json.loads((out / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['stops'] == {'osm': 'stops-osm.json', 'avv': 'stops-avv.json'}
    assert manifest['sets']['avv']['attribution'] == 'Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet'
    assert manifest['sets']['avv']['inputs'][0]['name'] == 'GTFS_AVV.zip'
    signs = json.loads((out / 'stops-osm.json').read_text(encoding='utf-8'))
    assert [e[1] for e in signs['entries']] == ['Krankenhaus']
    assert signs['license'] == 'ODbL 1.0'
    lines = json.loads((out / 'stops-avv.json').read_text(encoding='utf-8'))
    assert lines['license'] == 'CC BY 4.0' and lines['validTo'] == '2025-12-14'
    assert 'abgelaufen' in report.read_text(encoding='utf-8')

    # Fehlt die Datei des AVV: weiter mit OpenStreetMap, keine Linien, alte stops-avv.json weg
    assert build.main([*args, '--gtfs', str(tmp_path / 'fehlt.zip')]) == 0
    manifest = json.loads((out / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['stops'] == {'osm': 'stops-osm.json'}
    assert 'avv' not in manifest['sets']
    assert not (out / 'stops-avv.json').exists()
    signs = json.loads((out / 'stops-osm.json').read_text(encoding='utf-8'))
    assert [e[1] for e in signs['entries']] == ['Krankenhaus', 'Lerchenstraße']


# ---- Echte Daten (übersprungen ohne data/raw) ---------------------------------------------------------------------
needs_osm = pytest.mark.skipif(not OSM_RAW.is_file(), reason=f'raw data missing: {OSM_RAW}')
needs_gtfs = pytest.mark.skipif(not (OSM_RAW.is_file() and GTFS_RAW.is_file()), reason=f'raw data missing: {GTFS_RAW}')


@pytest.fixture(scope='module')
def real_osm() -> stops.OsmStops:
    return stops.collect(read_osm(OSM_RAW), EXTENT)


@needs_osm
def test_real_stops_in_the_extent(real_osm: stops.OsmStops) -> None:
    # Gezählt am 24.12.2026 im OSM-Auszug (data/raw/avv/AUFTRAG.md): 18 Haltestellen mit Namen
    assert sorted(s.name for s in real_osm.stops) == sorted(
        [
            'Altes Rathaus', 'Bahnhof', 'Dompfaffstraße', 'Fellhornstraße', 'Festplatz', 'Friedhof', 'Krankenhaus',
            'Landwirtschaftsschule', 'Lerchenstraße', 'Mindelheimer Straße', 'Nebelhornstraße', 'Osram', 'Sägewerk',
            'Schulzentrum', 'Strickerweg', 'Taubentalstraße', 'Wertachau', 'Hiltenfingen Kellerwirtschaft',
        ]
    )
    named = {s.name: s for s in real_osm.stops}
    assert len(named['Schulzentrum'].elements) == 18
    assert 'node/8894761302' in {e.osm for e in named['Osram'].elements}
    assert [e.osm for e in named['Altes Rathaus'].outliers] == ['node/8894708745']
    assert [(round(e.x), round(e.z)) for e in real_osm.unnamed] == [(-307, 190)]
    assert (named['Krankenhaus'].shelter, named['Krankenhaus'].bench) == ('yes', 'yes')


@needs_gtfs
def test_real_timetable(real_osm: stops.OsmStops) -> None:
    feed = gtfs.read_feed(GTFS_RAW)
    avv = gtfs.collect(feed, EXTENT)
    linked = busreport.link(real_osm.stops, avv)
    signs = {s.name for s in busreport.with_sign(real_osm.stops, linked)}
    assert len(signs) == 16 and 'Lerchenstraße' not in signs and 'Fellhornstraße' not in signs
    assert [line.ref for line in linked['de:09772:7203'].lines] == ['704', '706', '707']
    # Der Steig B am Alten Rathaus liegt auch laut Fahrplan 200 m nördlich (4 m neben der Lage in OSM): Er zählt ins
    # Mittel. Der ferne Steig „Schulzentrum“ (7211:0:A) liegt 120 m neben dem Steig A des Fahrplans: Er bleibt draußen.
    point = next(p for p in linked['de:09772:7201'].points if p.id == 'de:09772:7201:0:B')
    assert abs(point.z - -453) < 5
    fresh = stops.collect(read_osm(OSM_RAW), EXTENT).stops
    busreport.confirm(fresh, avv)
    named = {s.name: s for s in fresh}
    assert [e.osm for e in named['Altes Rathaus'].confirmed] == ['node/8894708745']
    assert (round(named['Altes Rathaus'].x), round(named['Altes Rathaus'].z)) == (-342, -269)
    assert [e.osm for e in named['Schulzentrum'].outliers] == ['node/1212492577']
    assert named['Schulzentrum'].confirmed == []
    # Annahme Schultage: Fahrten mit +ss fahren in den Herbstferien (3. bis 7. November 2025) nicht
    autumn = {date(2025, 11, d) for d in range(3, 8)}
    school = [days for service, days in feed.services.items() if gtfs.is_school_only(service)]
    assert school and all(not (days & autumn) for days in school)


@needs_gtfs
@pytest.mark.skipif(not LOD2_RAW.is_file(), reason=f'raw data missing: {LOD2_RAW}')
def test_real_report_is_complete(tmp_path: Path) -> None:
    text = build.stops_report(OSM_RAW, GTFS_RAW, date(2026, 12, 24))
    for heading in ('Haltestellen laut OpenStreetMap', 'Ohne Schild', 'Nur im Fahrplan', 'Steige außerhalb des Mittels', 'Steige ohne Namen'):
        assert f'## {heading}' in text
    assert text.count('\n| ') == 19
