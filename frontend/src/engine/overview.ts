/**
 * Überblick über alle Ladesäulen und alle Dachanlagen (data/raw/schilder/AUFTRAG.md), rein und ohne WebGL: Was in der
 * Stadt liegt, was zu einem Ort zusammenfällt, was auf den Schildern steht und welcher Blick alle Orte in den freien
 * Teil des Bilds legt. Kein Ort wird bevorzugt. Gezeichnet werden die Schilder wie die des Filters „Orte“
 * (engine/poiSigns.ts, engine/webgl/PoiSigns.ts).
 */
import { BOUNDS, cameraPosition, type View } from './camera';
import { CHARGING_LOOK, type ChargingState } from './charging';
import { toCity } from './geo';
import type { GroupLabel, PoiSignInput } from './poiSigns';
import type { Rect } from './signLayout';
import type { RoofPlant } from './solar';

/** Liegt der Punkt im gebauten Ausschnitt der Stadt? */
export function inTown(point: { x: number; z: number }): boolean {
  return point.x >= BOUNDS.x0 && point.x <= BOUNDS.x1 && point.z >= BOUNDS.z0 && point.z <= BOUNDS.z1;
}

/**
 * Nur drei Nachkommastellen in Länge und Breite (48.194 / 10.754): Die Lage stimmt dann nur auf rund 100 m. Die Seite
 * schreibt „Lage ungefähr“ dazu und legt nichts zusammen.
 */
export function roughLocation(lon: number, lat: number): boolean {
  const coarse = (value: number) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;
  return coarse(lon) && coarse(lat);
}

/** Bildpunkt eines Punkts der Szene bei einem Blick; null hinter der Kamera. Wie die Kamera der Engine (fov senkrecht) */
export function projectPoint(view: View, screen: { width: number; height: number; fov?: number }, point: { x: number; y: number; z: number }): { sx: number; sy: number } | null {
  const camera = cameraPosition(view);
  const fx = view.x - camera.x;
  const fy = view.y - camera.y;
  const fz = view.z - camera.z;
  const length = Math.hypot(fx, fy, fz) || 1;
  const f = { x: fx / length, y: fy / length, z: fz / length };
  // rechts = vorwärts × oben, oben = rechts × vorwärts
  const rl = Math.hypot(f.z, f.x) || 1;
  const r = { x: -f.z / rl, y: 0, z: f.x / rl };
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: point.x - camera.x, y: point.y - camera.y, z: point.z - camera.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) {
    return null;
  }
  const half = Math.tan((((screen.fov ?? 30) / 2) * Math.PI) / 180);
  const aspect = screen.width / Math.max(1, screen.height);
  const nx = (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * half * aspect);
  const ny = (v.x * u.x + v.y * u.y + v.z * u.z) / (depth * half);
  return { sx: ((nx + 1) / 2) * screen.width, sy: ((1 - ny) / 2) * screen.height };
}

/** Näher als so nah rückt der Überblick nicht heran (Meter): Ein einzelner Ort bleibt im Viertel erkennbar */
export const OVERVIEW_MIN_DISTANCE = 420;
/**
 * So weit darf der Überblick wegrücken (Meter), weiter als LIMITS.maxDistance beim freien Zoomen: Am Telefon hochkant
 * ist das Bild so schmal, dass die Stadt von Ost nach West sonst nicht hineinpasst.
 */
export const OVERVIEW_MAX_DISTANCE = 18_000;
/** Blickrichtung des Überblicks: wie die Startansicht; steil ist für kleine freie Flächen (Telefon mit offenem Blatt) */
export const OVERVIEW_LOOK = { azimuth: 14, elevation: 38, steep: 56 } as const;

/**
 * Blick, bei dem alle Punkte im freien Rechteck des Bilds liegen (free, Pixel der Bühne), so nah wie möglich und in
 * dessen Mitte. Bei fester Blickrichtung ist das eine Rechnung ohne Probieren: Im Achsenkreuz der Kamera (rechts, oben,
 * vorwärts) ist jede Kante des Rechtecks eine Gerade, die Lage der Kamera folgt aus den äußersten Punkten je Kante.
 * Ohne Punkte null (die Seite zeigt dann die Startansicht).
 */
export function fitView(
  points: readonly { x: number; y: number; z: number }[],
  screen: { width: number; height: number; fov?: number },
  free: Rect,
  look: { azimuth: number; elevation: number },
  limits: { min: number; max: number } = { min: OVERVIEW_MIN_DISTANCE, max: OVERVIEW_MAX_DISTANCE },
): View | null {
  if (points.length === 0) {
    return null;
  }
  const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  const unit = cameraPosition({ x: 0, y: 0, z: 0, distance: 1, azimuth: look.azimuth, elevation: look.elevation });
  // Achsen wie in projectPoint: vorwärts zum Blickpunkt, rechts = vorwärts × oben, oben = rechts × vorwärts
  const f = { x: -unit.x, y: -unit.y, z: -unit.z };
  const rl = Math.hypot(f.z, f.x) || 1;
  const r = { x: -f.z / rl, y: 0, z: f.x / rl };
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const half = Math.tan((((screen.fov ?? 30) / 2) * Math.PI) / 180);
  const aspect = screen.width / Math.max(1, screen.height);
  // Kanten des freien Rechtecks als Steigung gegen die Tiefe
  const tLeft = ((2 * free.left) / screen.width - 1) * half * aspect;
  const tRight = Math.max(tLeft + 1e-6, ((2 * free.right) / screen.width - 1) * half * aspect);
  const tBottom = (1 - (2 * free.bottom) / screen.height) * half;
  const tTop = Math.max(tBottom + 1e-6, (1 - (2 * free.top) / screen.height) * half);
  let rightLow = -Infinity;
  let rightHigh = Infinity;
  let upLow = -Infinity;
  let upHigh = Infinity;
  for (const point of points) {
    const a = point.x * r.x + point.y * r.y + point.z * r.z;
    const b = point.x * u.x + point.y * u.y + point.z * u.z;
    const c = point.x * f.x + point.y * f.y + point.z * f.z;
    rightLow = Math.max(rightLow, a - tRight * c);
    rightHigh = Math.min(rightHigh, a - tLeft * c);
    upLow = Math.max(upLow, b - tTop * c);
    upHigh = Math.min(upHigh, b - tBottom * c);
  }
  // So weit vorn wie möglich: Dort berührt die Punktwolke zwei gegenüberliegende Kanten
  let forward = Math.min((rightHigh - rightLow) / (tRight - tLeft), (upHigh - upLow) / (tTop - tBottom));
  let view: View = { x: 0, y, z: 0, distance: limits.min, azimuth: look.azimuth, elevation: look.elevation };
  for (let step = 0; step < 4; step += 1) {
    // Quer und hoch in die Mitte dessen, was bei dieser Tiefe erlaubt ist
    const right = (rightLow + tRight * forward + rightHigh + tLeft * forward) / 2;
    const up = (upLow + tTop * forward + upHigh + tBottom * forward) / 2;
    const camera = { x: right * r.x + up * u.x + forward * f.x, y: right * r.y + up * u.y + forward * f.y, z: right * r.z + up * u.z + forward * f.z };
    // Blickpunkt: wo der Blick die Höhe der Punkte trifft
    const reach = (y - camera.y) / f.y;
    const distance = Math.min(limits.max, Math.max(limits.min, reach));
    view = { ...view, x: camera.x + f.x * reach, z: camera.z + f.z * reach, distance };
    if (Math.abs(distance - reach) < 0.5) {
      break;
    }
    forward -= distance - reach;
  }
  return view;
}

/** Was die Seite von einem Standort aus /api/live braucht */
export interface SiteInput {
  id: string;
  name?: string | null;
  lon: number;
  lat: number;
  state: ChargingState;
  available?: number | null;
  occupied?: number | null;
}

export interface OverviewSite<T extends SiteInput = SiteInput> {
  site: T;
  x: number;
  z: number;
  /** Lage nur auf rund 100 m genau (roughLocation) */
  rough: boolean;
  /** Zustand, bei veralteten Daten immer „kein Status“ */
  state: ChargingState;
  /** Freie und belegte Ladepunkte; 0, wenn die Antwort keine Zahl nennt oder veraltet ist */
  free: number;
  taken: number;
}

/** Standorte in der Stadt und außerhalb; ohne gültige Lage fällt ein Eintrag weg. stale: alle ohne Status */
export function splitSites<T extends SiteInput>(sites: readonly T[], stale: boolean): { inside: OverviewSite<T>[]; outside: OverviewSite<T>[] } {
  const inside: OverviewSite<T>[] = [];
  const outside: OverviewSite<T>[] = [];
  for (const site of sites) {
    if (!Number.isFinite(site.lon) || !Number.isFinite(site.lat)) {
      continue;
    }
    const at = toCity(site.lon, site.lat);
    const state: ChargingState = stale ? 'unknown' : site.state;
    const free = stale ? 0 : (site.available ?? (state === 'free' ? 1 : 0));
    const taken = stale ? 0 : (site.occupied ?? (state === 'occupied' ? 1 : 0));
    (inTown(at) ? inside : outside).push({ site, ...at, rough: roughLocation(site.lon, site.lat), state, free, taken });
  }
  return { inside, outside };
}

const ORDER: Record<ChargingState, number> = { free: 0, occupied: 1, unknown: 2 };

/** Reihenfolge der Liste: freie zuerst, dann belegte, dann ohne Status; darin nach Entfernung (falls bekannt), dann Name */
export function sortSites<T extends SiteInput>(sites: readonly OverviewSite<T>[], from: { x: number; z: number } | null): (OverviewSite<T> & { distance: number | null })[] {
  return sites
    .map((entry) => ({ ...entry, distance: from === null ? null : Math.hypot(entry.x - from.x, entry.z - from.z) }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.distance ?? 0) - (b.distance ?? 0) || (a.site.name ?? '').localeCompare(b.site.name ?? '', 'de') || a.site.id.localeCompare(b.site.id));
}

/** Wort am Schild: „3 frei“, „belegt“, „kein Status“. Es zählen nur Ladepunkte mit Status */
export function chargingWord(free: number, taken: number): string {
  return free > 0 ? `${free} frei` : taken > 0 ? CHARGING_LOOK.occupied.word : CHARGING_LOOK.unknown.word;
}

/** Die Summen der Ladepunkte aus /api/live (dort gelesen aus „totals“ von Singoldstrom, nicht hier gezählt) */
export interface ChargingTotals {
  chargePoints?: number | null;
  live?: boolean;
  available: number | null;
  occupied: number | null;
  outOfService?: number | null;
  unknown?: number | null;
  withoutLive?: number | null;
}

/**
 * „12 von 47 Ladepunkten frei“ und getrennt, was die übrigen sind: belegt, außer Betrieb, Status veraltet (Live-Eintrag
 * ohne aktuellen Status), kein Status verfügbar (keine Quelle meldet einen). Ohne aktuellen Status bleibt nur die Zahl
 * der Ladepunkte. null ohne diese Zahl.
 */
export function chargingSummary(totals: ChargingTotals): { text: string; parts: string[] } | null {
  const points = totals.chargePoints ?? null;
  if (points === null) {
    return null;
  }
  const all = `${points} ${points === 1 ? 'Ladepunkt' : 'Ladepunkte'}`;
  const { available, occupied } = totals;
  if (totals.live !== true || available === null || occupied === null) {
    return { text: `${all}. Status gerade nicht abrufbar.`, parts: [] };
  }
  const parts = [
    ['belegt', occupied],
    ['außer Betrieb', totals.outOfService ?? 0],
    ['Status veraltet', totals.unknown ?? 0],
    ['kein Status verfügbar', totals.withoutLive ?? 0],
  ] as const;
  return {
    // Sagt kein Ladepunkt frei oder belegt, wäre „0 von 27 frei“ mehr, als bekannt ist
    text: available + occupied === 0 ? all : `${available} von ${points} ${points === 1 ? 'Ladepunkt' : 'Ladepunkten'} frei`,
    parts: parts.filter(([, count]) => count > 0).map(([label, count]) => `${label}: ${count}`),
  };
}

/** Ein Ort im Überblick: ein Schild, auch wenn mehrere Einträge am selben Punkt liegen */
export interface Spot<T> {
  id: string;
  x: number;
  z: number;
  members: T[];
}

/** Einträge näher als so viele Meter sind ein Ort (derselbe Parkplatz, dasselbe Dach) */
export const SAME_SPOT = 20;

/** Fasst Einträge am selben Punkt zusammen, in der Reihenfolge der Eingabe; der erste gibt Ort und Nummer */
export function spots<T extends { x: number; z: number }>(entries: readonly T[], id: (entry: T) => string, radius: number = SAME_SPOT): Spot<T>[] {
  const result: Spot<T>[] = [];
  for (const entry of entries) {
    const near = result.find((spot) => Math.hypot(spot.x - entry.x, spot.z - entry.z) <= radius);
    if (near === undefined) {
      result.push({ id: id(entry), x: entry.x, z: entry.z, members: [entry] });
    } else {
      near.members.push(entry);
    }
  }
  return result;
}

const shape = (body: string): string => `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">${body}</svg>`;
/** Formen wie an den Säulen und in der Textfassung: Kreis frei, Quadrat belegt, Ring kein Status; die Farbe kommt dazu */
export const CHARGING_GLYPH: Record<ChargingState, string> = {
  free: shape(`<circle cx="7" cy="7" r="5.5" fill="${CHARGING_LOOK.free.color}" stroke="#fff" stroke-width="1.5"/>`),
  occupied: shape(`<rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="${CHARGING_LOOK.occupied.color}" stroke="#fff" stroke-width="1.5"/>`),
  unknown: shape(`<circle cx="7" cy="7" r="4.5" fill="none" stroke="${CHARGING_LOOK.unknown.color}" stroke-width="3"/>`),
};
/** Schlichtes Modul: Rechteck mit Raster, nur currentColor */
export const ROOF_GLYPH =
  '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14l2 14H3L5 5Z"/><path d="M12 5v14M4 12h16"/></svg>';

const stateOf = (free: number, taken: number): ChargingState => (free > 0 ? 'free' : taken > 0 ? 'occupied' : 'unknown');
/**
 * Platz eines Schilds im Überblick (Pixel, mit Luft): So breit ist das längste („kein Status“, „6 Dächer, 1 400 kW“).
 * Orte, deren Schilder sich sonst berührten, kommen in eine Gruppe; die Kamera lässt am Rand halb so viel frei.
 */
export const OVERVIEW_SIGN = { charging: 128, roofs: 184 } as const;

const TONE = { free: 'open', occupied: 'closed', unknown: 'unknown' } as const;

/** Schilder des Überblicks „Ladesäulen“: je Ort eins, freie zuerst (sie verschwinden nie unter belegten) */
export function chargingSigns(sites: readonly OverviewSite[]): { signs: PoiSignInput[]; spots: Spot<OverviewSite>[]; group: GroupLabel } {
  const list = spots([...sites].sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.site.id.localeCompare(b.site.id)), (entry) => entry.site.id);
  const sums = new Map(list.map((spot) => [spot.id, { free: spot.members.reduce((sum, m) => sum + m.free, 0), taken: spot.members.reduce((sum, m) => sum + m.taken, 0) }]));
  const signs = list.map((spot): PoiSignInput => {
    const { free, taken } = sums.get(spot.id) ?? { free: 0, taken: 0 };
    const state = stateOf(free, taken);
    const first = spot.members[0]?.site.name ?? null;
    return {
      id: spot.id,
      x: spot.x,
      z: spot.z,
      name: chargingWord(free, taken),
      kind: first === null || first === '' ? 'Ladesäule' : `Ladesäule ${first}`,
      state: free + taken === 0 ? 'kein Ladepunkt meldet seinen Status' : `${free} von ${free + taken} ${free + taken === 1 ? 'Ladepunkt' : 'Ladepunkten'} mit Status frei`,
      tone: TONE[state],
      suffix: null,
      glyph: CHARGING_GLYPH[state],
      place: null,
    };
  });
  const group: GroupLabel = (members) => {
    const free = members.reduce((sum, member) => sum + (sums.get(member.id)?.free ?? 0), 0);
    const taken = members.reduce((sum, member) => sum + (sums.get(member.id)?.taken ?? 0), 0);
    const word = chargingWord(free, taken);
    // Am Schild stehen die freien Ladepunkte, nicht die Zahl der Orte: Das Kästchen trägt deshalb die Form des Zustands
    return { count: null, glyph: CHARGING_GLYPH[stateOf(free, taken)], text: word, label: `${word}, ${members.length} Orte mit Ladesäulen: hineinzoomen` };
  };
  return { signs, spots: list, group };
}

const KW = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
/** „744 kW“, ab 10 000 mit Punkt, darunter mit schmalem Leerzeichen wie im Fließtext: „1 400 kW“ */
export function kwText(kw: number): string {
  return `${KW.format(Math.round(kw)).replace(/\./g, '\u202f')} kW`;
}

/**
 * Schilder des Überblicks „Dächer“: je Dach ein Zeichen und die installierte Leistung, mehrere Anlagen auf einem
 * Gebäude zusammengezählt. Kein Name der Anlage (keine Firmennamen); nur Dachanlagen, die /api/plants einzeln ausweist
 * (roofPlants), nie private. Anlagen außerhalb der Stadt fallen weg.
 */
export function roofSigns(plants: readonly RoofPlant[]): { signs: PoiSignInput[]; spots: Spot<RoofPlant>[]; group: GroupLabel } {
  const list = spots(
    plants.filter(inTown).sort((a, b) => a.id.localeCompare(b.id)),
    (plant) => plant.id,
  );
  const sums = new Map(list.map((spot) => [spot.id, spot.members.reduce((sum, plant) => sum + plant.kw, 0)]));
  const signs = list.map(
    (spot): PoiSignInput => ({
      id: spot.id,
      x: spot.x,
      z: spot.z,
      name: kwText(sums.get(spot.id) ?? 0),
      kind: spot.members.length === 1 ? 'Dachanlage' : `${spot.members.length} Dachanlagen auf einem Dach`,
      state: 'installierte Leistung',
      tone: 'none',
      suffix: null,
      glyph: ROOF_GLYPH,
      place: null,
    }),
  );
  const group: GroupLabel = (members) => {
    const text = `${members.length} Dächer, ${kwText(members.reduce((sum, member) => sum + (sums.get(member.id) ?? 0), 0))}`;
    return { count: String(members.length), text: text.replace(/^\d+ /, ''), label: `${text} installiert: hineinzoomen` };
  };
  return { signs, spots: list, group };
}
