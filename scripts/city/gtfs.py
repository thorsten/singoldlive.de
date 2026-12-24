"""Lines per bus stop from the timetable of the AVV (GTFS, CC BY 4.0), for ``stops-avv.json``.

``read_feed`` keeps every stop time with its departure, so departures can be added later without reading the feed
again; this file only summarises: for each stop (stop number, see ``stops.stop_number``) the lines that run there
within the validity of the feed, with up to two destinations (most frequent first) and whether a line runs only on
school days. A stop where a trip only lets people off (``pickup_type`` 1, or the last stop of the trip) does not count
for that trip. Destinations are weighted by the number of days a trip runs.

The calendar follows the GTFS reference: ``calendar.txt`` gives weekdays between two dates, ``calendar_dates.txt``
adds (1) or removes (2) single days. The validity is the first to the last day any service runs.

School days: the AVV marks services that run only on school days with ``+ss`` in the ``service_id`` (the feed has no
other field for it). This is an assumption checked against the autumn holidays in the tests and listed in the check
report; docs/DECISIONS.md explains it.
"""

from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .geo import Extent, project, quantize
from .stops import line_key, stop_number

AVV_FIELDS = ('id', 'name', 'x', 'z', 'lines', 'osm')
LINE_FIELDS = ('ref', 'to', 'schoolOnly')
#: Marker of school-day services in ``service_id`` (see module docstring)
SCHOOL_DAYS = '+ss'
#: At most this many destinations per line and stop
MAX_DESTINATIONS = 2
#: Abbreviations in stop names and headsigns of the AVV, written out for the card (whole words only); "…str." and
#: "Str." become "…straße" and "Straße" in place_name
ABBREVIATIONS = {
    'Schwabm.': 'Schwabmünchen',
    'Unterm.': 'Untermeitingen',
    'Oberottmarsh.': 'Oberottmarshausen',
    'Straßb.': 'Straßberg',
    'Hbf': 'Hauptbahnhof',
    'Gh': 'Gasthaus',
    'Rath.': 'Rathaus',
    'Landwirtschaftssch.': 'Landwirtschaftsschule',
    'Schwabmühlh.Str.': 'Schwabmühlhauser Straße',
    'Abzw.': 'Abzweigung',
}


@dataclass(frozen=True)
class GtfsStop:
    """A stop point of the feed (one platform): id, name, position in local metres."""

    id: str
    name: str
    x: float
    z: float


@dataclass(frozen=True)
class StopTime:
    """One stop of a trip: stop point, order, departure (``HH:MM:SS``, may pass 24:00) and pickup and drop-off type."""

    stop_id: str
    sequence: int
    departure: str
    pickup: int
    drop_off: int


@dataclass(frozen=True)
class Trip:
    """A trip: id, route, service and headsign."""

    id: str
    route_id: str
    service_id: str
    headsign: str


@dataclass
class Feed:
    """What the summary (and later the departures) need from a GTFS feed."""

    stops: dict[str, GtfsStop] = field(default_factory=dict)
    #: route_id to line number (``route_short_name``)
    routes: dict[str, str] = field(default_factory=dict)
    trips: dict[str, Trip] = field(default_factory=dict)
    #: trip_id to its stops in order
    times: dict[str, list[StopTime]] = field(default_factory=dict)
    #: service_id to the days it runs
    services: dict[str, frozenset[date]] = field(default_factory=dict)


@dataclass(frozen=True)
class Line:
    """A line at a stop: number, destinations (most frequent first) and whether it runs only on school days."""

    ref: str
    to: tuple[str, ...]
    school_only: bool


@dataclass
class AvvStop:
    """A stop of the timetable: stop number, name, mean position of its stop points and its lines."""

    id: str
    name: str
    x: float
    z: float
    lines: list[Line]
    points: list[GtfsStop]
    #: Id of the OSM stop it was joined to by name and distance (``name:<name>``), if it has no common stop number
    osm: str | None = None


def _rows(files: dict[str, bytes], name: str) -> list[dict[str, str]]:
    if name not in files:
        return []
    return list(csv.DictReader(io.StringIO(files[name].decode('utf-8-sig'))))


def _read_files(path: Path) -> dict[str, bytes]:
    if path.is_dir():
        return {p.name: p.read_bytes() for p in sorted(path.glob('*.txt'))}
    with zipfile.ZipFile(path) as archive:
        return {Path(n).name: archive.read(n) for n in sorted(archive.namelist()) if n.endswith('.txt')}


def parse_date(text: str) -> date:
    """GTFS date ``YYYYMMDD``."""
    return date(int(text[:4]), int(text[4:6]), int(text[6:8]))


def service_days(calendar: list[dict[str, str]], exceptions: list[dict[str, str]]) -> dict[str, frozenset[date]]:
    """Days per service from ``calendar.txt`` and ``calendar_dates.txt``."""
    weekdays = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')
    days: dict[str, set[date]] = defaultdict(set)
    for row in calendar:
        start, end = parse_date(row['start_date']), parse_date(row['end_date'])
        runs = [row.get(w, '0') == '1' for w in weekdays]
        day = start
        while day <= end:
            if runs[day.weekday()]:
                days[row['service_id']].add(day)
            day += timedelta(days=1)
    for row in exceptions:
        day = parse_date(row['date'])
        if row['exception_type'] == '1':
            days[row['service_id']].add(day)
        elif row['exception_type'] == '2':
            days[row['service_id']].discard(day)
    return {service: frozenset(values) for service, values in sorted(days.items())}


def read_feed(path: str | Path) -> Feed:
    """Read a GTFS feed from a zip file or a directory of ``.txt`` files."""
    files = _read_files(Path(path))
    feed = Feed()
    for row in _rows(files, 'stops.txt'):
        x, z = project(float(row['stop_lon']), float(row['stop_lat']))
        feed.stops[row['stop_id']] = GtfsStop(row['stop_id'], row['stop_name'], x, z)
    for row in _rows(files, 'routes.txt'):
        feed.routes[row['route_id']] = row.get('route_short_name') or row.get('route_long_name', '')
    for row in _rows(files, 'trips.txt'):
        feed.trips[row['trip_id']] = Trip(row['trip_id'], row['route_id'], row['service_id'], row.get('trip_headsign', ''))
    for row in _rows(files, 'stop_times.txt'):
        feed.times.setdefault(row['trip_id'], []).append(
            StopTime(
                row['stop_id'],
                int(row['stop_sequence']),
                row.get('departure_time', ''),
                int(row.get('pickup_type') or 0),
                int(row.get('drop_off_type') or 0),
            )
        )
    for stops in feed.times.values():
        stops.sort(key=lambda s: s.sequence)
    feed.services = service_days(_rows(files, 'calendar.txt'), _rows(files, 'calendar_dates.txt'))
    return feed


def validity(feed: Feed) -> tuple[date, date] | None:
    """First and last day on which any service runs; ``None`` for a feed without days."""
    days = [d for values in feed.services.values() for d in values]
    return (min(days), max(days)) if days else None


def expired(valid: tuple[date, date] | None, today: date) -> bool:
    """True when the last day of the timetable lies before today (or there is no timetable)."""
    return valid is None or valid[1] < today


def place_name(text: str) -> str:
    """AVV name written out: "Augsburg, Hbf" gives "Augsburg Hauptbahnhof"."""
    for short in sorted(ABBREVIATIONS, key=len, reverse=True):
        text = re.sub(rf'(?<![\w.]){re.escape(short)}(?![\w])', ABBREVIATIONS[short], text)
    text = re.sub(r'(?<=\w)str\.(?=[\s,]|$)', 'straße', text)
    text = re.sub(r'(?<![\w.])Str\.(?=[\s,]|$)', 'Straße', text)
    return re.sub(r'\s+', ' ', text.replace(', ', ' ')).strip()


def stop_name(name: str) -> str:
    """Name of a stop point without the town in front and without the platform: "Schwabm., Krankenhaus A" gives
    "Krankenhaus"."""
    text = name
    for prefix in ('Schwabm., ', 'Schwabmünchen, '):
        if text.startswith(prefix):
            text = text[len(prefix) :]
            break
    text = re.sub(r'\s+(?:\d+\s+)?[A-Z][a-z]?\d?$|\s+(?:Nord|Süd|Sued|West|Ost)$', '', text)
    return place_name(text)


def is_school_only(service_id: str) -> bool:
    """Service that runs only on school days (marker ``+ss``, see module docstring)."""
    return SCHOOL_DAYS in service_id.split('#')[0]


def lines_by_stop(feed: Feed, numbers: set[str] | None = None) -> dict[str, list[Line]]:
    """Lines per stop number (all stops, or only ``numbers``), sorted by line number."""
    weights: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    school: dict[tuple[str, str], bool] = {}
    for trip_id, stops in sorted(feed.times.items()):
        trip = feed.trips.get(trip_id)
        days = len(feed.services.get(trip.service_id, ())) if trip is not None else 0
        if trip is None or days == 0 or len(stops) < 2:
            continue
        ref = feed.routes.get(trip.route_id, '')
        last = feed.stops.get(stops[-1].stop_id)
        destination = place_name(trip.headsign) if trip.headsign else place_name(last.name if last else '')
        for stop in stops[:-1]:
            number = stop_number(stop.stop_id)
            if stop.pickup == 1 or (numbers is not None and number not in numbers):
                continue
            if number == stop_number(stops[-1].stop_id):
                continue
            key = (number, ref)
            weights[key][destination] += days
            school[key] = school.get(key, True) and is_school_only(trip.service_id)
    result: dict[str, list[Line]] = defaultdict(list)
    for (number, ref), counts in sorted(weights.items()):
        destinations = sorted(counts, key=lambda d: (-counts[d], d))[:MAX_DESTINATIONS]
        result[number].append(Line(ref, tuple(destinations), school[(number, ref)]))
    for lines in result.values():
        lines.sort(key=lambda line: line_key(line.ref))
    return dict(sorted(result.items()))


def collect(feed: Feed, extent: Extent) -> list[AvvStop]:
    """Stops whose stop points lie (on average) inside the extent, with their lines; sorted by stop number."""
    points: dict[str, list[GtfsStop]] = defaultdict(list)
    for stop in feed.stops.values():
        number = stop_number(stop.id)
        if number:
            points[number].append(stop)
    lines = lines_by_stop(feed, set(points))
    result: list[AvvStop] = []
    for number, members in sorted(points.items()):
        x = sum(p.x for p in members) / len(members)
        z = sum(p.z for p in members) / len(members)
        if extent.x0 <= x <= extent.x1 and extent.z0 <= z <= extent.z1:
            name = Counter(stop_name(p.name) for p in members).most_common(1)[0][0]
            result.append(AvvStop(number, name, x, z, lines.get(number, []), sorted(members, key=lambda p: p.id)))
    return result


def encode(stops: list[AvvStop], valid: tuple[date, date] | None, meta: dict[str, Any]) -> bytes:
    """JSON with the validity and one compact entry per line: id, name, x and z in decimetres, lines, OSM id."""
    head = dict(meta)
    head['validFrom'] = valid[0].isoformat() if valid else None
    head['validTo'] = valid[1].isoformat() if valid else None
    head['fields'] = list(AVV_FIELDS)
    head['lineFields'] = list(LINE_FIELDS)
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    rows = [
        json.dumps(
            [s.id, s.name, quantize(s.x), quantize(s.z), [[line.ref, list(line.to), 1 if line.school_only else 0] for line in s.lines], s.osm],
            ensure_ascii=False,
            separators=(',', ':'),
        )
        for s in stops
    ]
    text += ',\n "entries": [\n' + ',\n'.join(rows) + '\n ]\n}\n'
    return text.encode('utf-8')
