"""Path network (``osm/paths.bin``): access rules, splitting, directions, encoding. All OSM input is synthetic."""

from __future__ import annotations

from pathlib import Path

from scripts.city.osm import read_osm
from scripts.city.paths import (
    BIKE_BACKWARD,
    BIKE_FORWARD,
    BIKE_PRIVATE,
    BRIDGE,
    DISMOUNT,
    FOOT,
    FOOT_PRIVATE,
    LEVEL_CROSSING,
    LIT,
    PAVED_FLAG,
    STEPS,
    TUNNEL,
    UNPAVED_FLAG,
    bike_access,
    bike_oneway,
    build_paths,
    decode_paths,
    edge_flags,
    encode_paths,
    foot_access,
    is_network_way,
)

from .conftest import SyntheticOsm


def test_specific_tag_wins_over_access() -> None:
    assert foot_access({'highway': 'service', 'access': 'private', 'foot': 'yes'}) == 'yes'
    assert foot_access({'highway': 'service', 'access': 'private'}) == 'private'
    assert foot_access({'highway': 'residential', 'foot': 'use_sidepath'}) == 'no'
    assert foot_access({'highway': 'track', 'access': 'no'}) == 'no'
    assert foot_access({'highway': 'cycleway'}) == 'no'
    assert foot_access({'highway': 'cycleway', 'foot': 'designated'}) == 'yes'
    assert bike_access({'highway': 'service', 'access': 'no', 'bicycle': 'yes'}) == 'yes'
    assert bike_access({'highway': 'residential', 'bicycle': 'use_sidepath'}) == 'no'
    assert bike_access({'highway': 'footway', 'bicycle': 'dismount'}) == 'dismount'


def test_foot_ways_only_with_bicycle_tag() -> None:
    assert bike_access({'highway': 'footway'}) == 'no'
    assert bike_access({'highway': 'pedestrian'}) == 'no'
    assert bike_access({'highway': 'footway', 'bicycle': 'yes'}) == 'yes'
    assert bike_access({'highway': 'path'}) == 'yes'
    assert bike_access({'highway': 'path', 'bicycle': 'no'}) == 'no'


def test_no_bicycle_on_steps_whatever_the_tags() -> None:
    assert bike_access({'highway': 'steps', 'bicycle': 'yes'}) == 'no'
    flags = edge_flags({'highway': 'steps', 'bicycle': 'designated'})
    assert flags & (BIKE_FORWARD | BIKE_BACKWARD) == 0
    assert flags & STEPS and flags & FOOT


def test_oneway_for_bicycles() -> None:
    assert bike_oneway({'oneway': 'yes'}) == 1
    assert bike_oneway({'oneway': '-1'}) == -1
    assert bike_oneway({'oneway': 'yes', 'oneway:bicycle': 'no'}) == 0
    assert bike_oneway({'oneway:bicycle': 'yes'}) == 1
    assert bike_oneway({'junction': 'roundabout'}) == 1
    assert bike_oneway({'oneway': 'yes', 'cycleway': 'opposite'}) == 0
    flags = edge_flags({'highway': 'residential', 'oneway': 'yes'})
    assert flags & BIKE_FORWARD and not flags & BIKE_BACKWARD


def test_attribute_flags() -> None:
    assert edge_flags({'highway': 'footway', 'lit': 'yes', 'surface': 'asphalt'}) & (LIT | PAVED_FLAG) == LIT | PAVED_FLAG
    assert edge_flags({'highway': 'track'}) & UNPAVED_FLAG
    assert edge_flags({'highway': 'footway', 'tunnel': 'yes', 'layer': '-1'}) & TUNNEL
    assert edge_flags({'highway': 'footway', 'bridge': 'yes'}) & BRIDGE
    assert edge_flags({'highway': 'service', 'access': 'private'}) & (FOOT_PRIVATE | BIKE_PRIVATE) == FOOT_PRIVATE | BIKE_PRIVATE
    assert edge_flags({'highway': 'footway', 'bicycle': 'dismount'}) & DISMOUNT


def test_skipped_ways() -> None:
    for highway in ('proposed', 'construction', 'platform'):
        assert not is_network_way({'highway': highway})
    assert not is_network_way({'highway': 'pedestrian', 'area': 'yes'})
    assert not is_network_way({'highway': 'footway', 'access': 'no'})
    assert is_network_way({'highway': 'service', 'access': 'private'})


def _network(tmp_path: Path, osm: SyntheticOsm):
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    return build_paths(read_osm(path))


def _line(osm: SyntheticOsm, ids: list[str], tags: dict[str, str]) -> None:
    body = ''.join(f'<nd ref="{r}"/>' for r in ids) + ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
    osm.ways.append(f'<way id="{osm.next_id}">{body}</way>')
    osm.next_id += 1


def test_nodes_only_at_junctions_and_ends(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    p = [osm.node(x, 0) for x in (0, 50, 100, 150)]
    _line(osm, p, {'highway': 'residential', 'name': 'Hauptweg'})
    _line(osm, [p[2], osm.node(100, 80)], {'highway': 'footway'})
    # Ein abgetrenntes kleines Stück fällt weg (nur der größte zusammenhängende Teil bleibt)
    osm.way([(500, 500), (520, 500)], {'highway': 'footway'})
    network = _network(tmp_path, osm)
    assert len(network.nodes) == 4
    assert len(network.edges) == 3
    assert network.names == ['Hauptweg']
    lengths = sorted(e.length for e in network.edges)
    assert lengths == [500, 800, 1000]
    inner = [e.inner for e in network.edges if e.length == 1000]
    assert inner == [[(500, 0)]]
    assert network.stats['paths_foot_nodes'] == 7
    assert network.stats['paths_foot_junctions'] == 6
    assert network.stats['paths_foot_largest_permille'] == round(1000 * 5 / 7)


def test_private_driveways_stay_flagged_and_level_crossings_split(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    a = osm.node(0, 0)
    crossing = osm.node(40, 0, {'railway': 'level_crossing'})
    b = osm.node(80, 0)
    _line(osm, [a, crossing, b], {'highway': 'residential'})
    _line(osm, [b, osm.node(80, 30)], {'highway': 'service', 'access': 'private'})
    network = _network(tmp_path, osm)
    assert sum(1 for n in network.nodes if n[2] & LEVEL_CROSSING) == 1
    assert len(network.edges) == 3
    assert sum(1 for e in network.edges if e.flags & FOOT_PRIVATE) == 1
    assert network.stats['paths_private_ways'] == 1


def test_bicycle_directions_follow_the_stored_edge(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    # Von Süden nach Norden digitalisiert: Die Kante läuft im Speicher vom kleineren zum größeren Knotenindex (nach z sortiert)
    osm.way([(0, 100), (0, 0)], {'highway': 'residential', 'oneway': 'yes'})
    network = _network(tmp_path, osm)
    (edge,) = network.edges
    assert network.nodes[edge.a][1] < network.nodes[edge.b][1]
    assert edge.flags & BIKE_BACKWARD and not edge.flags & BIKE_FORWARD


def test_platform_targets_and_round_trip(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    osm.way([(0, 0), (30, 0), (60, 0)], {'highway': 'footway', 'name': 'Bahnhofsweg'})
    osm.way([(20, -5), (40, -5), (40, 5), (20, 5)], {'railway': 'platform', 'ref': '3'}, closed=True)
    network = _network(tmp_path, osm)
    assert network.platforms == [(3, 300, 0)]
    decoded = decode_paths(encode_paths(network))
    assert decoded.nodes == network.nodes
    assert decoded.edges == network.edges
    assert decoded.names == network.names
    assert decoded.platforms == network.platforms
