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

/**
 * Eine amtliche Wetterwarnung des Deutschen Wetterdienstes für die Stadt. Die Texte (headline, description,
 * instruction, sender) stehen hier genau so, wie die Quelle sie liefert: Die Seite gibt sie nur als Text aus.
 */
export interface WarningItem {
  id: string;
  /** 1 (Minor) bis 4 (Extreme) nach CAP, 0 bei unbekannter Stufe */
  level: number;
  severity: string;
  /** „Stufe 3 von 4“ */
  levelText: string;
  event: string | null;
  headline: string;
  description: string | null;
  instruction: string | null;
  sender: string | null;
  sent: string | null;
  start: string | null;
  expires: string | null;
  /** Beginnt erst */
  upcoming: boolean;
  /** „bis Dienstag 04:00 Uhr“ oder „ab 00:00 Uhr“ */
  period: string;
  /** „Gültig von … bis ….“ */
  validity: string;
  /** Link der Warnung, sonst alle Warnungen beim DWD; immer eine http(s)-Adresse */
  url: string;
}

/**
 * Block „warnings“ in /api/live. state: none = frischer Abruf ohne Warnung, active = frischer Abruf mit Warnung,
 * unknown = kein oder zu alter Abruf. Bei unknown sagt die Seite nie „keine Warnung“.
 */
export interface WarningsBlock extends Block {
  attribution: string;
  state: 'none' | 'active' | 'unknown';
  text: string;
  /** Steht neben Warnungen eines alten Abrufs, die nach eigener Zeit noch gelten */
  staleNote: string | null;
  url: string;
  /** Ab dieser Stufe bleibt das Band auch bei „Nur Stadt“ stehen */
  prominentLevel: number;
  items: WarningItem[];
}

/**
 * Eine Stunde der Vorhersage von Open-Meteo (Modellwerte). Temperatur, Wetterlage, Bewölkung und Wind gelten zur
 * Zeit `time`; Niederschlag und Schneefall sind die Summen der Stunde davor.
 */
export type WeatherHour = {
  time: string;
  temperature: number;
  weatherCode: number;
  cloudCover: number;
  precipitation: number;
  snowfall: number;
  windSpeed: number;
  windDirection: number;
};

export interface LiveResponse {
  /** Zeitpunkt der Antwort; daran erkennt die Seite einen alten Stand (lib/freshness.ts) */
  generatedAt: string;
  /** short: dieselbe Meldung in einer Zeile für den Kopf bei offener Karte; fehlt in Antworten aus alten Caches */
  headline: { text: string; short?: string; rule: number; since: string };
  values: LiveValue[];
  trains: Block & { departures: Departure[] };
  solar: Block & { pvKw: number | null; installedKwp: number | null; todayKwh: number | null; glow: number | null };
  /**
   * Die Summen zählt Singoldstrom einmal auf dem Server; die Seite liest sie nur. available + occupied + outOfService +
   * unknown + withoutLive ergibt chargePoints. Die neuen Felder fehlen in Antworten aus alten Caches.
   */
  charging: Block & {
    /** Alle Ladepunkte; je Standort die größere Zahl aus Register und Live-Quelle. null bei veralteten Daten */
    chargePoints?: number | null;
    /** Der Status ist höchstens 30 Minuten alt; sonst sind die Zahlen unten null und alle Säulen grau */
    live?: boolean;
    /** Wann Singoldstrom den Status zuletzt geholt hat; null, wenn die Quelle nichts nennt */
    liveUpdatedAt?: string | null;
    available: number | null;
    occupied: number | null;
    outOfService?: number | null;
    /** Live-Eintrag vorhanden, aber kein aktueller oder kein gemeldeter Status */
    unknown?: number | null;
    /** Keine Quelle meldet für diesen Ladepunkt einen Status */
    withoutLive?: number | null;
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
    /**
     * Vorhersage des Wettermodells für heute Abend, je volle Stunde von 18 bis 24 Uhr Ortszeit, auch schon vergangene.
     * Leer ohne aktuelles Wetter. Noch nirgends angezeigt.
     */
    evening: WeatherHour[];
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
  /** Amtliche Wetterwarnungen; fehlt in Antworten aus dem Cache eines älteren Stands und gilt dann als unbekannt */
  warnings?: WarningsBlock;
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
