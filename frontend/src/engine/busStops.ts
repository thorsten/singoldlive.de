/**
 * Bushaltestellen, rein und ohne WebGL: Lage und Name aus stops-osm.json (OpenStreetMap, ODbL), Linien aus
 * stops-avv.json (Fahrplan des AVV, CC BY 4.0). Beide Dateien bleiben getrennt (scripts/city/FORMAT.md); hier werden
 * sie über die Haltestellennummer verbunden. Fehlt die Datei des AVV, stehen die Haltestellen ohne Linien da; ist der
 * Fahrplan abgelaufen, zeigt die Karte „Fahrplan abgelaufen“ statt der Linien.
 */

export interface BusLine {
  /** Liniennummer, zum Beispiel „704“ */
  ref: string;
  /** Ziele, häufigstes zuerst, höchstens zwei */
  to: string[];
  schoolOnly: boolean;
}

export type Amenity = 'yes' | 'some' | 'no' | null;

export interface BusStop {
  /** Haltestellennummer (de:09772:7203) oder name:<Name> */
  id: string;
  name: string;
  /** Meter der Stadt */
  x: number;
  z: number;
  shelter: Amenity;
  bench: Amenity;
  wheelchair: 'yes' | 'limited' | 'no' | null;
  /** Linien laut Fahrplan; null ohne Fahrplan */
  lines: BusLine[] | null;
  /** Woher die Lage stammt: OpenStreetMap, oder der Fahrplan, wenn OSM die Haltestelle nicht kennt */
  place: 'osm' | 'avv';
}

export interface Timetable {
  validFrom: string;
  validTo: string;
}

export interface BusStops {
  stops: BusStop[];
  /** null: keine Datei des AVV, also keine Linien */
  timetable: Timetable | null;
}

const AMENITIES = new Set(['yes', 'some', 'no']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function amenity(value: unknown): Amenity {
  return typeof value === 'string' && AMENITIES.has(value) ? (value as Amenity) : null;
}

function entries(file: unknown): unknown[][] {
  const list = typeof file === 'object' && file !== null ? (file as { entries?: unknown }).entries : undefined;
  return Array.isArray(list) ? list.filter((entry): entry is unknown[] => Array.isArray(entry)) : [];
}

function parseLines(value: unknown): BusLine[] {
  const result: BusLine[] = [];
  for (const line of Array.isArray(value) ? (value as unknown[]) : []) {
    if (!Array.isArray(line)) {
      continue;
    }
    const [ref, to, school] = line as unknown[];
    if (typeof ref === 'string' && Array.isArray(to)) {
      result.push({ ref, to: to.filter((d): d is string => typeof d === 'string'), schoolOnly: school === 1 });
    }
  }
  return result;
}

/**
 * Verbindet die beiden Dateien: jede Haltestelle aus stops-osm.json, Linien aus dem Eintrag mit derselben Nummer in
 * stops-avv.json (oder dem, dessen Feld osm auf sie zeigt). Ohne Datei des AVV (avv null) sind die Linien null.
 * Haltestellen des Fahrplans mit Linie, die OpenStreetMap nicht kennt, kommen mit der Lage laut Fahrplan dazu
 * (place 'avv'); Wartehäuschen, Bank und Barrierefreiheit sind dann unbekannt.
 */
export function parseBusStops(osm: unknown, avv: unknown): BusStops {
  const lines = new Map<string, BusLine[]>();
  const linked = new Set<string>();
  const avvOnly: { id: string; name: string; x: number; z: number; lines: BusLine[] }[] = [];
  for (const [id, name, x, z, list, link] of entries(avv)) {
    if (typeof id === 'string') {
      lines.set(id, parseLines(list));
      if (typeof link === 'string') {
        lines.set(link, parseLines(list));
        linked.add(id);
      }
      if (typeof name === 'string' && name !== '' && typeof x === 'number' && typeof z === 'number') {
        avvOnly.push({ id, name, x: x / 10, z: z / 10, lines: parseLines(list) });
      }
    }
  }
  const head = typeof avv === 'object' && avv !== null ? (avv as { validFrom?: unknown; validTo?: unknown }) : null;
  const timetable =
    head !== null && typeof head.validFrom === 'string' && typeof head.validTo === 'string' && DATE.test(head.validFrom) && DATE.test(head.validTo)
      ? { validFrom: head.validFrom, validTo: head.validTo }
      : null;
  const stops: BusStop[] = [];
  for (const [id, name, x, z, shelter, bench, wheelchair] of entries(osm)) {
    if (typeof id !== 'string' || typeof name !== 'string' || name === '' || typeof x !== 'number' || typeof z !== 'number') {
      continue;
    }
    stops.push({
      id,
      name,
      x: x / 10,
      z: z / 10,
      shelter: amenity(shelter),
      bench: amenity(bench),
      wheelchair: wheelchair === 'yes' || wheelchair === 'limited' || wheelchair === 'no' ? wheelchair : null,
      lines: timetable === null ? null : (lines.get(id) ?? []),
      place: 'osm',
    });
  }
  const known = new Set(stops.map((stop) => stop.id));
  if (timetable !== null) {
    for (const stop of avvOnly) {
      if (!known.has(stop.id) && !linked.has(stop.id) && stop.lines.length > 0) {
        stops.push({ ...stop, shelter: null, bench: null, wheelchair: null, place: 'avv' });
      }
    }
  }
  stops.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return { stops, timetable };
}

/** Tag im Kalender von Schwabmünchen als JJJJ-MM-TT */
export function localDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Abgelaufen, wenn der letzte Tag des Fahrplans vor heute liegt */
export function timetableExpired(timetable: Timetable, now: Date): boolean {
  return timetable.validTo < localDay(now);
}

/** „15.12.2024“ aus „2024-12-15“ */
export function germanDate(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}

/** Zweite Zeile der Karte: „Bushaltestelle · mit Wartehäuschen“, nur was OpenStreetMap einträgt */
export function stopSubtitle(stop: Pick<BusStop, 'shelter' | 'bench' | 'wheelchair'>): string {
  const parts = ['Bushaltestelle'];
  if (stop.shelter === 'yes') {
    parts.push(stop.bench === 'yes' ? 'mit Wartehäuschen und Bank' : 'mit Wartehäuschen');
  } else if (stop.shelter === 'some') {
    parts.push('Wartehäuschen nicht an jedem Steig');
  } else if (stop.bench === 'yes') {
    parts.push('mit Bank');
  }
  if (stop.wheelchair === 'yes') {
    parts.push('rollstuhlgerecht');
  } else if (stop.wheelchair === 'limited') {
    parts.push('eingeschränkt rollstuhlgerecht');
  } else if (stop.wheelchair === 'no') {
    parts.push('nicht rollstuhlgerecht');
  }
  return parts.join(' · ');
}

/** „nach Augsburg Hauptbahnhof“, mit zweitem Ziel „nach Gennach oder Schwabmünchen Bahnhof“ */
export function lineDestination(line: BusLine): string {
  return line.to.length === 0 ? '' : `nach ${line.to.join(' oder ')}`;
}

/** Ab so vielen Linien zeigt die Karte zuerst nur die ersten fünf */
export const LINES_FOLDED = 6;
export const LINES_SHOWN = 5;

/** Linien, die die Karte zeigt: ab sechs die ersten fünf, bis jemand „Alle 11 Linien“ wählt */
export function shownLines(lines: readonly BusLine[], all: boolean): { shown: readonly BusLine[]; more: string | null } {
  if (all || lines.length < LINES_FOLDED) {
    return { shown: lines, more: null };
  }
  return { shown: lines.slice(0, LINES_SHOWN), more: `Alle ${lines.length} Linien` };
}

/** Rufbus AktiVVo aus /api/meta (config/packages/singoldlive.yaml) */
export interface Rufbus {
  name: string;
  area?: string;
  checked: string;
  checkedAt?: string;
  hours: { weekdays: [number, number]; weekend: [number, number] };
  phone: string;
  bookingUrl: string;
}

/** Prüft die Angaben aus /api/meta; null, wenn etwas fehlt */
export function parseRufbus(value: unknown): Rufbus | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const r = value as Record<string, unknown>;
  const hours = r['hours'] as Record<string, unknown> | undefined;
  const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number');
  if (
    typeof r['name'] !== 'string' ||
    typeof r['checked'] !== 'string' ||
    typeof r['phone'] !== 'string' ||
    typeof r['bookingUrl'] !== 'string' ||
    !r['bookingUrl'].startsWith('https://') ||
    typeof hours !== 'object' ||
    hours === null ||
    !pair(hours['weekdays']) ||
    !pair(hours['weekend'])
  ) {
    return null;
  }
  return {
    name: r['name'],
    ...(typeof r['area'] === 'string' ? { area: r['area'] } : {}),
    checked: r['checked'],
    ...(typeof r['checkedAt'] === 'string' ? { checkedAt: r['checkedAt'] } : {}),
    hours: { weekdays: hours['weekdays'], weekend: hours['weekend'] },
    phone: r['phone'],
    bookingUrl: r['bookingUrl'],
  };
}

/**
 * Heutige Bedienzeit als Satz. Montag bis Freitag gilt die Werktagszeit, Feiertage kennt die Seite nicht; deshalb
 * steht die Zeit für Feiertage an Werktagen dabei. Samstag und Sonntag gilt die Wochenendzeit.
 */
export function rufbusToday(rufbus: Pick<Rufbus, 'hours'>, now: Date): string {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', weekday: 'short' }).format(now);
  const weekend = day === 'Sat' || day === 'Sun';
  const [from, to] = weekend ? rufbus.hours.weekend : rufbus.hours.weekdays;
  const [holidayFrom, holidayTo] = rufbus.hours.weekend;
  return weekend ? `Heute ${from} bis ${to} Uhr.` : `Heute ${from} bis ${to} Uhr, an Feiertagen ${holidayFrom} bis ${holidayTo} Uhr.`;
}

/** Telefonnummer für den tel:-Link: nur Ziffern und ein führendes Plus */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** Bis zu diesem Abstand der Kamera steht der Name am Mast (wie bei den Orten), darüber nur das Zeichen */
export const STOP_LABEL_DISTANCE = 1600;

/** Spielraum um die Grenze (Meter): Erst darunter kommt der Name, erst darüber wieder das Zeichen, damit nichts flackert */
export const STOP_LABEL_HYSTERESIS = 100;

/**
 * Name oder Zeichen bei diesem Abstand. Mit dem bisherigen Zustand (shown) gilt ein Spielraum um die Grenze: Kleine
 * Bewegungen der Kamera nahe 1600 m schalten nicht hin und her.
 */
export function stopSign(distance: number, shown: 'label' | 'icon' | null = null): 'label' | 'icon' {
  if (shown === 'label') {
    return distance < STOP_LABEL_DISTANCE + STOP_LABEL_HYSTERESIS ? 'label' : 'icon';
  }
  if (shown === 'icon') {
    return distance < STOP_LABEL_DISTANCE - STOP_LABEL_HYSTERESIS ? 'label' : 'icon';
  }
  return distance < STOP_LABEL_DISTANCE ? 'label' : 'icon';
}

/** Ein festes Ortsschild gleichen Namens näher als so viele Meter: Der Mast trägt dann nur das Bus-Zeichen */
export const SAME_SIGN_DISTANCE = 120;

/**
 * Steht schon ein festes Schild gleichen Namens daneben (der Bahnhof): Dann zeigt der Mast nur das Bus-Zeichen, damit
 * nicht zweimal „Bahnhof“ übereinander steht. landmarks: Name und Lage der festen Schilder (engine/landmarks.ts).
 */
export function nameShownElsewhere(stop: Pick<BusStop, 'name' | 'x' | 'z'>, landmarks: readonly { name: string; x: number; z: number }[]): boolean {
  return landmarks.some((landmark) => landmark.name === stop.name && Math.hypot(landmark.x - stop.x, landmark.z - stop.z) < SAME_SIGN_DISTANCE);
}

/** Höhe des Masts und des Schilds darauf (Meter) */
export const MAST = { height: 3.2, radius: 0.08, plate: 0.7 } as const;

let cached: Promise<BusStops> | null = null;

/** Lädt beide Dateien einmal; stops-avv.json darf fehlen (dann keine Linien), stops-osm.json auch (dann keine Haltestellen) */
export function loadBusStops(base = '/city', fetcher: typeof fetch = fetch): Promise<BusStops> {
  const json = (path: string): Promise<unknown> =>
    fetcher(`${base}/${path}`)
      .then((response) => (response.ok ? (response.json() as Promise<unknown>) : null))
      .catch(() => null);
  cached ??= Promise.all([json('stops-osm.json'), json('stops-avv.json')]).then(([osm, avv]) => {
    if (osm === null) {
      // Ohne Netz: beim nächsten Mal noch einmal versuchen
      cached = null;
    }
    return parseBusStops(osm, avv);
  });
  return cached;
}

/** Nur für Tests */
export function resetBusStops(): void {
  cached = null;
}
