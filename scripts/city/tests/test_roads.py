"""Road network for the drawn cars (``osm/roads.bin``): selection, speeds, directions, encoding. All OSM input is synthetic."""

from __future__ import annotations

from pathlib import Path

from scripts.city.osm import read_osm
from scripts.city.roads import (
    ALL_DAYS,
    BACKWARD,
    CONDITIONAL,
    FORWARD,
    LIVING,
    URBAN,
    WALKING_PACE,
    Condition,
    build_roads,
    car_access,
    decode_roads,
    encode_roads,
    is_road,
    oneway,
    parse_condition,
    parse_speed,
    speeds,
)

from .conftest import SyntheticOsm


def test_only_public_roads_for_cars() -> None:
    assert is_road({'highway': 'residential'})
    assert is_road({'highway': 'living_street'})
    assert is_road({'highway': 'secondary', 'motor_vehicle': 'yes', 'access': 'no'})
    assert not is_road({'highway': 'service'})
    assert not is_road({'highway': 'track'})
    assert not is_road({'highway': 'footway'})
    assert not is_road({'highway': 'residential', 'access': 'private'})
    assert not is_road({'highway': 'residential', 'motor_vehicle': 'agricultural'})
    assert not is_road({'highway': 'residential', 'area': 'yes'})
    # The most specific tag decides
    assert car_access({'access': 'no', 'motorcar': 'designated'})
    assert not car_access({'vehicle': 'no'})


def test_speeds_from_maxspeed() -> None:
    assert parse_speed('30') == 30
    assert parse_speed('DE:zone30') == 30
    assert parse_speed('DE:urban') == URBAN
    assert parse_speed('walk') == WALKING_PACE
    assert parse_speed('20 mph') == 32
    assert parse_speed('signals') is None
    assert parse_speed(None) is None
    # Without a sign: 50 in town; living streets always walking pace, whatever maxspeed says
    assert speeds({'highway': 'residential'}) == (URBAN, URBAN)
    assert speeds({'highway': 'residential', 'maxspeed': '30'}) == (30, 30)
    assert speeds({'highway': 'living_street', 'maxspeed': '30'}) == (WALKING_PACE, WALKING_PACE)
    assert speeds({'highway': 'secondary', 'maxspeed': '70', 'maxspeed:backward': '50'}) == (70, 50)


def test_conditional_limits() -> None:
    assert parse_condition('30 @ (07:00-17:00)') == Condition(30, ALL_DAYS, 420, 1020)
    assert parse_condition('30 @ (Mo-Fr 07:00-17:00)') == Condition(30, 0b0011111, 420, 1020)
    assert parse_condition('30 @ Sa 08:00-12:00') == Condition(30, 0b0100000, 480, 720)
    assert parse_condition('30 @ (Fr-Mo 22:00-24:00)') == Condition(30, 0b1110001, 1320, 1440)
    assert parse_condition('30 @ wet') is None
    assert parse_condition('30 @ (Xx 07:00-17:00)') is None
    assert parse_condition('30 @ (25:00-26:00)') is None
    assert parse_condition(None) is None


def test_one_way_streets() -> None:
    assert oneway({'oneway': 'yes'}) == 1
    assert oneway({'oneway': '-1'}) == -1
    assert oneway({'junction': 'roundabout'}) == 1
    assert oneway({'oneway': 'no', 'junction': 'roundabout'}) == 0
    assert oneway({}) == 0


def _network(tmp_path: Path, osm: SyntheticOsm):
    path = tmp_path / 'map.osm'
    path.write_text(osm.xml(), encoding='utf-8')
    return build_roads(read_osm(path))


def _line(osm: SyntheticOsm, ids: list[str], tags: dict[str, str]) -> None:
    body = ''.join(f'<nd ref="{r}"/>' for r in ids) + ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
    osm.ways.append(f'<way id="{osm.next_id}">{body}</way>')
    osm.next_id += 1


def test_nodes_at_junctions_and_where_the_limit_changes(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    p = [osm.node(x, 0) for x in (0, 50, 100, 150, 200)]
    _line(osm, p[:3], {'highway': 'residential', 'maxspeed': '50'})
    _line(osm, p[2:], {'highway': 'residential', 'maxspeed': '30'})
    _line(osm, [p[1], osm.node(50, 80)], {'highway': 'living_street'})
    # Parking aisle and a detached piece drop out
    _line(osm, [p[4], osm.node(200, 40)], {'highway': 'service'})
    osm.way([(900, 900), (950, 900)], {'highway': 'residential'})
    network = _network(tmp_path, osm)
    assert len(network.nodes) == 5
    assert sorted((e.length, e.attributes.forward) for e in network.edges) == [(500, 50), (500, 50), (800, 7), (1000, 30)]
    assert network.stats['roads_edges'] == 4
    assert network.stats['roads_m'] == 280
    assert network.stats['roads_30_m'] == 100
    assert network.stats['roads_living_m'] == 80
    assert network.stats['roads_oneway_edges'] == 0
    living = next(e for e in network.edges if e.attributes.flags & LIVING)
    assert living.attributes.forward == living.attributes.backward == WALKING_PACE


def test_direction_and_speeds_follow_the_stored_edge(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    # Drawn from south to north: stored from the smaller to the larger node index (sorted by z), so everything swaps
    osm.way([(0, 100), (0, 0)], {'highway': 'secondary', 'oneway': 'yes', 'maxspeed:forward': '70', 'maxspeed:backward': '50'})
    network = _network(tmp_path, osm)
    (edge,) = network.edges
    assert network.nodes[edge.a][1] < network.nodes[edge.b][1]
    assert edge.attributes.flags & BACKWARD and not edge.attributes.flags & FORWARD
    assert (edge.attributes.forward, edge.attributes.backward) == (50, 70)
    assert network.stats['roads_oneway_edges'] == 1


def test_round_trip_with_conditional_limit(tmp_path: Path) -> None:
    osm = SyntheticOsm()
    a, b, c = osm.node(0, 0), osm.node(60, 0), osm.node(60, 60)
    _line(osm, [a, b], {'highway': 'tertiary', 'maxspeed': '50', 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)'})
    _line(osm, [b, osm.node(90, 20), c], {'highway': 'residential', 'maxspeed': '30', 'oneway': 'yes'})
    network = _network(tmp_path, osm)
    assert network.stats['roads_conditional_edges'] == 1
    school = next(e for e in network.edges if e.attributes.flags & CONDITIONAL)
    assert school.attributes.condition == Condition(30, 0b0011111, 420, 1020)
    decoded = decode_roads(encode_roads(network))
    assert decoded.nodes == network.nodes
    assert decoded.edges == network.edges
    assert encode_roads(network) == encode_roads(_network(tmp_path, osm))
