/** Antworten der eigenen API (src/Controller/Api), soweit die Oberfläche sie nutzt */

export interface Block {
  updatedAt: string | null;
  stale: boolean;
  source: string;
}

export interface LiveValue {
  key: 'station' | 'roofs' | 'charging' | 'sky';
  label: string;
  value: string;
  detail: string;
  stale: boolean;
}

export interface Departure {
  time: string;
  planned: string;
  expected: string | null;
  delayMin: number;
  canceled: boolean;
  type: string;
  line: string | null;
  destination: string;
  direction: string | null;
  platform: string | null;
  track: 'east' | 'west';
}

export interface ChargingSite {
  id: string;
  name: string | null;
  lon: number;
  lat: number;
  state: 'free' | 'occupied' | 'unknown';
  /** Ladepunkte dieses Standorts; null bei veralteten Daten, fehlt in älteren Antworten (Cache des Service Workers) */
  available?: number | null;
  occupied?: number | null;
  /** Ohne Status oder außer Betrieb */
  withoutStatus?: number | null;
  /** Leistung und Stecker, wie das Ladesäulenregister sie nennt; fehlen bei Standorten, die nur die Live-Quelle kennt */
  powerKw?: number | null;
  connectors?: string[];
}

export interface LiveResponse {
  /** Zeitpunkt der Antwort; daran erkennt die Seite einen alten Stand (lib/freshness.ts) */
  generatedAt: string;
  /** short: dieselbe Meldung in einer Zeile für den Kopf bei offener Karte; fehlt in Antworten aus alten Caches */
  headline: { text: string; short?: string; rule: number; since: string };
  values: LiveValue[];
  trains: Block & { departures: Departure[] };
  solar: Block & { pvKw: number | null; installedKwp: number | null; todayKwh: number | null; glow: number | null };
  charging: Block & {
    available: number | null;
    occupied: number | null;
    withoutStatus: number | null;
    sites: ChargingSite[];
  };
  weather: Block & {
    temperature: number | null;
    weatherCode: number | null;
    cloudCover: number | null;
    precipitation: number | null;
    snowfall: number | null;
    snowing: boolean | null;
    snowDepth: number | null;
    windSpeed: number | null;
    windDirection: number | null;
    visibility: number | null;
    sun: { elevation: number; azimuth: number; sunrise: string | null; sunset: string | null };
  };
  /**
   * Was das Regenradar für die Stadt sagt (docs/PLAN.md 3.7): fällt etwas, kommt etwas, wann etwa. Die Art nennt das
   * Backend aus dem Wetter. Fehlt in Antworten, die noch aus dem Cache eines älteren Stands kommen.
   */
  rain?: Block & {
    state: 'dry' | 'falling' | 'coming' | null;
    kind: 'rain' | 'snow' | 'unknown' | null;
    startsAt: string | null;
    endsAt: string | null;
    mmH: number | null;
    peakMmH: number | null;
    text: string | null;
  };
}

export interface EventsResponse {
  events: { type: string; occurredAt: string; text: string }[];
}

export interface SourceStatus {
  label: string;
  required: boolean;
  stale: boolean;
  staleAfterMinutes: number;
  updatedAt: string | null;
  ageMinutes: number | null;
  lastAttempt: { at: string; status: string } | null;
  lastError: { at: string; message: string | null } | null;
}

export interface StatusResponse {
  generatedAt: string;
  ok: boolean;
  sources: Record<string, SourceStatus>;
  /** Hinweise, die /api/status nicht auf 503 setzen, etwa ein abgelaufener Fahrplan der Busse; fehlt in alten Antworten */
  notices?: { key: string; text: string }[];
}
