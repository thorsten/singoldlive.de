/**
 * Zustand, Filter und Reihenfolge der Orte, rein und ohne WebGL. Zeiten rechnet hours/ (immer Europe/Berlin); hier
 * kommt dazu, was Liste, Schilder und Karte daraus machen.
 */
import { toLonLat } from '../engine/geo';
import { lengthText } from '../engine/route/station';
import { hoursState, isOpenState, stateLabel, type HoursState } from '../hours';
import type { PoiSignInput } from '../engine/poiSigns';
import { glyphOf } from './glyphs';
import { inGroup, kindLabel, poiName, type Group, type Poi } from './pois';

/**
 * Wie ein Ort aussieht: offen (hell), schließt bald (hell, „bald zu“), zu (gedämpft, „zu“), unbekannt (dunkel, „?“),
 * none: ohne Öffnungszeiten, weil die Art keine hat (Briefkasten, Glascontainer …): dunkel, ohne Zusatz.
 */
export type Tone = 'open' | 'closing' | 'closed' | 'unknown' | 'none';

/**
 * Arten, für die OpenStreetMap meist keine Öffnungszeiten kennt: Fehlen sie, ist der Ort einfach da, nicht „unbekannt“.
 * Er gilt deshalb nie als offen, steht aber auch bei „nur offene“ in Liste und Stadt.
 */
export const WITHOUT_HOURS = new Set(['post_box', 'parcel_locker', 'glass_container', 'atm', 'toilets', 'defibrillator', 'hospital']);

export interface PoiStatus {
  state: HoursState;
  tone: Tone;
  /** „offen bis 18:00“, „zu, öffnet morgen um 8:00“, „keine Zeiten eingetragen“ */
  label: string;
  /** Zusatz auf dem Schild in der Stadt, damit der Zustand nicht nur an der Farbe hängt */
  sign: string | null;
}

export function poiStatus(poi: Pick<Poi, 'hours' | 'kind'>, now: Date): PoiStatus {
  const state = hoursState(poi.hours, now);
  if (state.kind === 'unknown' && state.reason === 'missing' && WITHOUT_HOURS.has(poi.kind)) {
    return { state, tone: 'none', label: 'keine Zeiten eingetragen', sign: null };
  }
  const label = stateLabel(state);
  switch (state.kind) {
    case 'open':
      return { state, tone: 'open', label, sign: null };
    case 'closing':
      return { state, tone: 'closing', label, sign: 'bald zu' };
    case 'closed':
      return { state, tone: 'closed', label, sign: 'zu' };
    case 'unknown':
      return { state, tone: 'unknown', label, sign: '?' };
  }
}

/** Hell in der Stadt und oben in der Liste */
export function isOpen(status: PoiStatus): boolean {
  return isOpenState(status.state);
}

export interface Entry {
  poi: Poi;
  status: PoiStatus;
  /** Meter vom gemerkten Haus oder von der Bildmitte */
  distance: number;
}

/**
 * Orte der Gruppe (ohne Gruppe: alle), mit „nur offene“ die offenen und die ohne Öffnungszeiten ihrer Art (tone none).
 * Reihenfolge: offene zuerst, dann nach Entfernung von from, bei gleicher Entfernung nach Name.
 */
export function entries(pois: readonly Poi[], group: Group | null, onlyOpen: boolean, now: Date, from: { x: number; z: number }): Entry[] {
  const result: Entry[] = [];
  for (const poi of pois) {
    if (group !== null && !inGroup(poi, group)) {
      continue;
    }
    const status = poiStatus(poi, now);
    if (onlyOpen && !isOpen(status) && status.tone !== 'none') {
      continue;
    }
    result.push({ poi, status, distance: Math.hypot(poi.x - from.x, poi.z - from.z) });
  }
  return result.sort(
    (a, b) => Number(isOpen(b.status)) - Number(isOpen(a.status)) || a.distance - b.distance || poiName(a.poi).localeCompare(poiName(b.poi), 'de'),
  );
}

/** „350 m“, „1,2 km“ */
export function distanceText(metres: number): string {
  return lengthText(metres);
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** „geprüft im Juli 2024“ aus „2024-07-21“ oder „2024-07“; null bei allem anderen */
export function checkLabel(check: string | null): string | null {
  const match = check === null ? null : /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(check);
  const month = match === null ? undefined : MONTHS[Number(match[2]) - 1];
  return match === null || month === undefined ? null : `geprüft im ${month} ${match[1]}`;
}

/** „am 3. Februar 2026“ aus „2026-02-03“ */
export function dayLabel(day: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = match === null ? undefined : MONTHS[Number(match[2]) - 1];
  return match === null || month === undefined ? null : `${Number(match[3])}. ${month} ${match[1]}`;
}

/** „Stimmt nicht?“: neuer Hinweis in OpenStreetMap genau an der Stelle des Orts (Rückrechnung wie engine/geo.ts) */
export function osmNoteUrl(poi: Pick<Poi, 'x' | 'z'>): string {
  const { lat, lon } = toLonLat(poi.x, poi.z);
  return `https://www.openstreetmap.org/note/new#map=19/${lat.toFixed(6)}/${lon.toFixed(6)}`;
}

/** Leere Liste: warum, damit „nichts offen“ nicht falsch klingt */
export function emptyText(onlyOpen: boolean, now: Date, pois: readonly Poi[]): string {
  if (pois.length === 0) {
    return 'Die Orte konnten nicht geladen werden.';
  }
  if (!onlyOpen) {
    return 'Hier gibt es keine Orte dieser Gruppe.';
  }
  const reasons = new Set(pois.map((poi) => poiStatus(poi, now).state).flatMap((state) => (state.kind === 'unknown' ? [state.reason] : [])));
  if (reasons.has('holiday')) {
    return 'Heute ist Feiertag: Ob offen ist, wissen die Zeiten aus OpenStreetMap nicht sicher. „Auch geschlossene“ zeigt alle Orte.';
  }
  if (reasons.has('early')) {
    return 'Heute kann vieles früher schließen: Ob offen ist, wissen die Zeiten aus OpenStreetMap nicht sicher. „Auch geschlossene“ zeigt alle Orte.';
  }
  return 'Gerade hat laut OpenStreetMap nichts davon offen. „Auch geschlossene“ zeigt alle Orte.';
}

/** Schilder für die Stadt (engine/poiSigns.ts) aus den Einträgen der gewählten Gruppe, in derselben Reihenfolge */
export function signsOf(list: readonly Entry[], group: Group): PoiSignInput[] {
  return list.map(({ poi, status }) => ({
    id: poi.id,
    x: poi.x,
    z: poi.z,
    name: poiName(poi),
    kind: kindLabel(poi),
    state: status.label,
    tone: status.tone,
    suffix: status.sign,
    glyph: glyphOf(poi.kind, group),
    place: poi.kind === 'supermarket' ? poi.place : null,
  }));
}
