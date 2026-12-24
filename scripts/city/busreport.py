"""Join bus stops of OpenStreetMap and of the AVV timetable, choose the stops with a sign, write the check report.

Both sources stay in their own files (``stops-osm.json``, ``stops-avv.json``). They are joined by the stop number;
an OSM stop without a number joins an AVV stop of the same name at most ``NAME_DISTANCE`` metres away, and the AVV
entry then carries the OSM id (``osm``), so the browser can join them without mixing the data.

A stop gets a sign when the timetable has at least one line there, or when the operator confirmed it
(``stops.CONFIRMED_WITHOUT_LINES``). Without a timetable every named OSM stop gets a sign, and no lines are shown.

The check report (Prüfbericht, Markdown) lists per stop the lines of the AVV and of OSM side by side, stops found in
only one source, platforms left out of the mean, unnamed platforms and how destinations were written out, so the
operator can check it with local knowledge.
"""

from __future__ import annotations

from datetime import date

from .gtfs import AvvStop, Feed, is_school_only, place_name, stop_name
from .stops import CONFIRMED_WITHOUT_LINES, Element, OsmStops, Stop

#: An OSM stop without a stop number joins an AVV stop of the same name at most this far away (metres)
NAME_DISTANCE = 60.0
#: A far platform counts again when the timetable has its stop point (same ``ref:IFOPT``) at most this far away
CONFIRM_DISTANCE = 25.0


def _ifopt(element: Element) -> str:
    """Full stop point number of an OSM element as the timetable writes it (``Sued`` in OSM is ``Süd`` there)."""
    value = element.tags.get('ref:IFOPT', '').split(';')[0].strip()
    return value[:-4] + 'Süd' if value.endswith(':Sued') else value


def confirm(osm: list[Stop], avv: list[AvvStop]) -> None:
    """Far platforms whose place the timetable confirms go back into the mean (data/raw/avv/AUFTRAG.md: "Lage mit
    dem Fahrplan vergleichen, sonst nicht ins Mittel nehmen"); the sign moves accordingly."""
    points = {p.id: p for a in avv for p in a.points}
    for stop in osm:
        confirmed = [
            e
            for e in stop.outliers
            if (p := points.get(_ifopt(e))) is not None and ((p.x - e.x) ** 2 + (p.z - e.z) ** 2) ** 0.5 <= CONFIRM_DISTANCE
        ]
        if not confirmed:
            continue
        platforms = [e for e in stop.elements if e.platform]
        kept = [e for e in platforms if e not in stop.outliers] + confirmed
        stop.x = sum(e.x for e in kept) / len(kept)
        stop.z = sum(e.z for e in kept) / len(kept)
        stop.outliers = [e for e in stop.outliers if e not in confirmed]
        stop.confirmed = confirmed


def _distance(a: Stop | AvvStop, b: Stop | AvvStop) -> float:
    return ((a.x - b.x) ** 2 + (a.z - b.z) ** 2) ** 0.5


def link(osm: list[Stop], avv: list[AvvStop]) -> dict[str, AvvStop]:
    """AVV stop per OSM stop id: same stop number, else same name within ``NAME_DISTANCE`` (sets ``AvvStop.osm``)."""
    by_id = {s.id: s for s in avv}
    linked: dict[str, AvvStop] = {}
    for stop in osm:
        if stop.id in by_id:
            linked[stop.id] = by_id[stop.id]
            continue
        candidates = [
            a for a in avv if a.name.casefold() == stop.name.casefold() and a.osm is None and _distance(a, stop) <= NAME_DISTANCE
        ]
        if candidates:
            match = min(candidates, key=lambda a: (_distance(a, stop), a.id))
            match.osm = stop.id
            linked[stop.id] = match
    return linked


def with_sign(osm: list[Stop], linked: dict[str, AvvStop] | None) -> list[Stop]:
    """Stops that get a sign: with a line in the timetable or confirmed; all of them without a timetable."""
    if linked is None:
        return list(osm)
    return [s for s in osm if (s.id in linked and linked[s.id].lines) or s.id in CONFIRMED_WITHOUT_LINES]


def _lines(stop: AvvStop | None) -> str:
    if stop is None:
        return '–'
    if not stop.lines:
        return 'keine'
    return ', '.join(f'{line.ref}{" (Schultage)" if line.school_only else ""} → {" / ".join(line.to)}' for line in stop.lines)


def _pos(x: float, z: float) -> str:
    return f'({x:.0f}, {z:.0f})'


def report(
    osm: OsmStops,
    avv: list[AvvStop] | None,
    feed: Feed | None,
    valid: tuple[date, date] | None,
    today: date,
) -> str:
    """The check report as Markdown."""
    out = [f'# Prüfbericht Bushaltestellen ({today.isoformat()})', '']
    out.append('Lage und Name: OpenStreetMap. Linien: Fahrplan des AVV (GTFS). OSM-Linien stehen nur zum Vergleich da.')
    out.append('')
    if avv is None or feed is None:
        out += ['**Fahrplan fehlt** (`data/raw/avv/GTFS_AVV.zip`): Alle OSM-Haltestellen bekommen ein Schild, Linien werden nicht angezeigt.', '']
        linked: dict[str, AvvStop] = {}
    else:
        confirm(osm.stops, avv)
        linked = link(osm.stops, avv)
        if valid is None:
            out += ['**Fahrplan ohne Verkehrstage.**', '']
        else:
            state = 'abgelaufen' if valid[1] < today else 'gültig'
            out += [f'Fahrplan gültig vom {valid[0].isoformat()} bis {valid[1].isoformat()}: **{state}** am {today.isoformat()}.', '']
    signs = {s.id for s in with_sign(osm.stops, linked if avv is not None else None)}

    out += ['## Haltestellen laut OpenStreetMap', '']
    out += ['| Haltestelle | Nummer | Schild | Lage (m) | Linien laut AVV | Linien laut OSM |', '|---|---|---|---|---|---|']
    for stop in osm.stops:
        found = linked.get(stop.id)
        how = '' if found is None or found.id == stop.id else f' (über Namen: {found.id})'
        out.append(
            f'| {stop.name} | {stop.id}{how} | {"ja" if stop.id in signs else "**nein**"} | {_pos(stop.x, stop.z)} | '
            f'{_lines(found) if avv is not None else "–"} | {", ".join(stop.osm_lines) or "keine"} |'
        )
    out.append('')

    without = [s for s in osm.stops if s.id not in signs]
    out += ['## Ohne Schild (keine Linie im Fahrplan, bis zur Bestätigung)', '']
    out += [f'- {s.name} ({s.id}), OSM-Linien: {", ".join(s.osm_lines) or "keine"}' for s in without] or ['- keine']
    out.append('')

    if avv is not None:
        known = {a.id for a in linked.values()}
        only_avv = [a for a in avv if a.id not in known]
        out += ['## Nur im Fahrplan (im Ausschnitt, kein Gegenstück in OSM)', '']
        out.append('Mit Linie: Schild an der Lage laut Fahrplan (der Browser nimmt sie aus `stops-avv.json`). Ohne Linie: kein Schild.')
        out.append('')
        far = [(stop, e) for stop in osm.stops for e in stop.outliers]
        for a in only_avv:
            sign = 'Schild an der Lage laut Fahrplan' if a.lines else 'kein Schild'
            near = [f'{e.osm} („{e.tags.get("name", "")}“, {((e.x - a.x) ** 2 + (e.z - a.z) ** 2) ** 0.5:.0f} m)' for _, e in far if ((e.x - a.x) ** 2 + (e.z - a.z) ** 2) ** 0.5 <= 40]
            hint = f'; in der Nähe der OSM-Steig {", ".join(near)}' if near else ''
            out.append(f'- {a.name} ({a.id}) bei {_pos(a.x, a.z)}, {sign}: {_lines(a)}{hint}')
        if not only_avv:
            out.append('- keine')
        out.append('')

    out += ['## Steige außerhalb des Mittels', '']
    rows = []
    points = {p.id: p for a in (avv or []) for p in a.points}
    for stop in osm.stops:
        for element in stop.outliers:
            ifopt = _ifopt(element)
            point = points.get(ifopt)
            versus = (
                f'Fahrplan: {point.name} bei {_pos(point.x, point.z)}, {((point.x - element.x) ** 2 + (point.z - element.z) ** 2) ** 0.5:.0f} m entfernt'
                if point is not None
                else 'im Fahrplan kein Steig mit dieser Nummer'
            )
            distance = ((stop.x - element.x) ** 2 + (stop.z - element.z) ** 2) ** 0.5
            rows.append(f'- {stop.name}: {element.osm} „{element.tags.get("name", "")}“ ({ifopt or "ohne Nummer"}) bei {_pos(element.x, element.z)}, {distance:.0f} m vom Schild. {versus}.')
    out += rows or ['- keine']
    out.append('')
    out += ['## Ferne Steige, deren Lage der Fahrplan bestätigt (im Mittel)', '']
    out += [
        f'- {stop.name}: {e.osm} „{e.tags.get("name", "")}“ ({_ifopt(e)}) bei {_pos(e.x, e.z)}; Schild jetzt bei {_pos(stop.x, stop.z)}.'
        for stop in osm.stops
        for e in stop.confirmed
    ] or ['- keine']
    out.append('')

    out += ['## Steige ohne Namen (weggelassen)', '']
    out += [f'- {e.osm} bei {_pos(e.x, e.z)}' for e in osm.unnamed] or ['- keine']
    out.append('')

    if feed is not None and avv is not None:
        out += ['## Ziele und Namen, wie ausgeschrieben', '']
        raw = sorted({t.headsign for t in feed.trips.values() if t.headsign and any(place_name(t.headsign) in line.to for a in avv for line in a.lines)})
        out += [f'- {text} → {place_name(text)}' for text in raw]
        names = sorted({(p.name, stop_name(p.name)) for a in avv for p in a.points})
        out += [f'- {text} → {short}' for text, short in names]
        out.append('')
        school = sorted({t.service_id for t in feed.trips.values() if is_school_only(t.service_id)})
        out += ['## Annahme Schultage', '']
        out.append(f'Fahrten mit `+ss` in der `service_id` gelten als „nur an Schultagen“ ({len(school)} Verkehrstage-Schlüssel). Bitte prüfen.')
        out.append('')
    return '\n'.join(out)
