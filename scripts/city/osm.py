"""Reader for the OpenStreetMap XML extract (port of ``starter/lies.py``).

The extract is a trusted input of the build (downloaded by the operator or the workflow). The standard library
parser does not resolve external entities, and expat limits entity expansion.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

from .geo import project

Tags = dict[str, str]


@dataclass(frozen=True)
class Way:
    """An OSM way: id, node references in order, tags."""

    id: str
    refs: list[str]
    tags: Tags


@dataclass(frozen=True)
class Member:
    """A relation member: type (``way``, ``node``, ``relation``), referenced id and role."""

    type: str
    ref: str
    role: str


@dataclass(frozen=True)
class Relation:
    """An OSM relation: id, members, tags."""

    id: str
    members: list[Member]
    tags: Tags


@dataclass
class OsmData:
    """Everything the builder needs from the extract, in file order.

    ``nodes`` maps every node id to local ``(x, z)`` metres, ``node_tags`` holds the tags of tagged nodes only.
    ``latest_timestamp`` is the newest ``timestamp`` attribute in the file (used as data date).
    """

    nodes: dict[str, tuple[float, float]] = field(default_factory=dict)
    node_tags: dict[str, Tags] = field(default_factory=dict)
    ways: list[Way] = field(default_factory=list)
    relations: list[Relation] = field(default_factory=list)
    latest_timestamp: str = ''

    def way_points(self, way: Way) -> list[tuple[float, float]]:
        """Coordinates of a way's nodes; nodes missing from the extract are skipped."""
        return [self.nodes[n] for n in way.refs if n in self.nodes]

    def charging_stations(self) -> list[tuple[float, float]]:
        """Positions of all nodes tagged ``amenity=charging_station`` (counted only, no longer baked into tiles)."""
        return [self.nodes[i] for i, t in self.node_tags.items() if t.get('amenity') == 'charging_station']


def read_osm(path: str | Path) -> OsmData:
    """Parse an OSM XML file (API 0.6 format) into :class:`OsmData`."""
    data = OsmData()
    latest = ''
    for element in ET.parse(path).getroot():
        tags = {t.get('k', ''): t.get('v', '') for t in element.findall('tag')}
        stamp = element.get('timestamp') or ''
        if stamp > latest:
            latest = stamp
        if element.tag == 'node':
            node_id = element.get('id', '')
            data.nodes[node_id] = project(float(element.get('lon', '0')), float(element.get('lat', '0')))
            if tags:
                data.node_tags[node_id] = tags
        elif element.tag == 'way':
            refs = [n.get('ref', '') for n in element.findall('nd')]
            data.ways.append(Way(element.get('id', ''), refs, tags))
        elif element.tag == 'relation':
            members = [
                Member(m.get('type', ''), m.get('ref', ''), m.get('role', '')) for m in element.findall('member')
            ]
            data.relations.append(Relation(element.get('id', ''), members, tags))
    data.latest_timestamp = latest
    return data
