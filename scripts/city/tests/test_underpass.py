"""Roads under railway bridges (``underpass.py``) and their section in ``trains.bin``. All OSM input is synthetic."""

from __future__ import annotations

import math
from pathlib import Path

from scripts.city.osm import read_osm
from scripts.city.tiles import decode_tile, encode_trains
from scripts.city.underpass import DEFAULT_CLEARANCE, RAMP, find_underpasses, parse_clearance

from .conftest import SyntheticOsm


def _line(osm: SyntheticOsm, ids: list[str], tags: dict[str, str]) -> str:
    body = ''.join(f'<nd ref="{r}"/>' for r in ids) + ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
    way_id = str(osm.next_id)
    osm.ways.append(f'<way id="{way_id}">{body}</way>')
    osm.next_id += 1
    return way_id


def _find(tmp_path: Path, osm: SyntheticOsm):
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    return find_underpasses(read_osm(path))


RAIL = {'railway': 'rail'}
BRIDGE = {'railway': 'rail', 'bridge': 'yes', 'layer': '1'}


def test_clearance_from_maxheight() -> None:
    assert parse_clearance('3.3') == 3.3
    assert parse_clearance('3,5 m') == 3.5
    assert parse_clearance('default') is None
    assert parse_clearance('0.5') is None
    assert parse_clearance(None) is None


def test_road_under_a_railway_bridge_without_a_tag_of_its_own(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    # Gleis von Süd nach Nord, die Brücke als eigener kurzer Weg; die Straße darunter in drei Stücken, nur maxheight
    south, a, b, north = osm.node(0, 200), osm.node(0, 6), osm.node(0, -6), osm.node(0, -200)
    _line(osm, [south, a], RAIL)
    _line(osm, [a, b], BRIDGE)
    _line(osm, [b, north], RAIL)
    w, e = osm.node(-6, 0), osm.node(6, 0)
    road = _line(osm, [w, e], {'highway': 'residential', 'maxheight': '3.3'})
    _line(osm, [osm.node(-300, 0), w], {'highway': 'residential'})
    _line(osm, [e, osm.node(60, 0), osm.node(300, 4)], {'highway': 'residential'})
    (found,) = _find(tmp_path, osm)
    assert found.way == road
    assert found.clearance == 33
    assert found.crossing == (0, 0)
    # Die Straße reicht über die verbundenen Wege RAMP Meter nach beiden Seiten
    xs = [x / 10 for x, _ in found.line]
    assert min(xs) == -RAMP and max(xs) == RAMP
    length = sum(math.dist(p, q) for p, q in zip(found.line, found.line[1:], strict=False)) / 10
    assert abs(length - 2 * RAMP) < 0.5


def test_level_crossings_footway_tunnels_and_two_tracks(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    # Bahnübergang: gemeinsamer Knoten, keine Unterführung
    crossing = osm.node(0, 0)
    _line(osm, [osm.node(0, 100), crossing, osm.node(0, -100)], RAIL)
    _line(osm, [osm.node(-50, 0), crossing, osm.node(50, 0)], {'highway': 'residential'})
    # Fußgängertunnel am Bahnhof bleibt ein Tunnel
    _line(osm, [osm.node(-20, 50), osm.node(20, 50)], {'highway': 'footway', 'tunnel': 'yes'})
    # Kfz-Straße mit tunnel=yes unter einem Gleis ohne Brückentag: offene Unterführung, Standardhöhe
    tunnel = _line(osm, [osm.node(-30, -60), osm.node(30, -60)], {'highway': 'tertiary', 'tunnel': 'yes'})
    # Zweites Gleis auf eigener Brücke daneben: eine Unterführung, nicht zwei
    _line(osm, [osm.node(8, -30), osm.node(8, -100)], BRIDGE)
    found = _find(tmp_path, osm)
    assert [u.way for u in found] == [tunnel]
    assert found[0].clearance == round(DEFAULT_CLEARANCE * 10)


def test_round_trip_in_trains_bin(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    _line(osm, [osm.node(0, 100), osm.node(0, -100)], BRIDGE)
    _line(osm, [osm.node(-150, 3), osm.node(150, -3)], {'highway': 'secondary'})
    underpasses = _find(tmp_path, osm)
    data = encode_trains([[(0, 1000), (0, -1000)]], underpasses)
    tile = decode_tile(data)
    assert tile['trains'] == [[(0, 1000), (0, -1000)]]
    (decoded,) = tile['underpasses']
    assert decoded == {'clearance': underpasses[0].clearance, 'crossing': underpasses[0].crossing, 'line': underpasses[0].line}
    # Ohne Unterführungen bleibt die Datei wie bisher
    assert 'underpasses' not in decode_tile(encode_trains([[(0, 0), (10, 0)]]))
