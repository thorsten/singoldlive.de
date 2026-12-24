/**
 * Orte mit Öffnungszeiten aus pois-osm.json (OpenStreetMap, ODbL; Format in scripts/city/FORMAT.md, Abschnitt „Orte
 * mit Öffnungszeiten“). Rein und ohne WebGL. Die Datei lädt loadPois() erst mit dem ersten Öffnen des Filters oder der
 * Suche; ohne Filter lädt die Startseite nichts davon.
 */
import { CONFIRMED_DEFIBRILLATORS, DEFIBRILLATORS_ENABLED } from './config';

export type Group = 'food' | 'shopping' | 'health' | 'everyday' | 'emergency';

/** Die fünf Gruppen in der Reihenfolge der Knöpfe */
export const GROUPS: readonly { key: Group; label: string }[] = [
  { key: 'food', label: 'Essen und Trinken' },
  { key: 'shopping', label: 'Einkaufen' },
  { key: 'health', label: 'Gesundheit' },
  { key: 'everyday', label: 'Alltag' },
  { key: 'emergency', label: 'Notfall' },
];

/** Art (kind) → Gruppen; Apotheken stehen in Gesundheit und Notfall */
const KIND_GROUPS: Record<string, readonly Group[]> = {
  restaurant: ['food'],
  cafe: ['food'],
  bakery: ['food'],
  fast_food: ['food'],
  ice_cream: ['food'],
  bar: ['food'],
  biergarten: ['food'],
  butcher: ['food'],
  supermarket: ['shopping'],
  chemist: ['shopping'],
  books: ['shopping'],
  florist: ['shopping'],
  clothes: ['shopping'],
  doityourself: ['shopping'],
  shop: ['shopping'],
  pharmacy: ['health', 'emergency'],
  doctors: ['health'],
  dentist: ['health'],
  physiotherapist: ['health'],
  bank: ['everyday'],
  atm: ['everyday'],
  post_office: ['everyday'],
  post_box: ['everyday'],
  parcel_locker: ['everyday'],
  glass_container: ['everyday'],
  toilets: ['everyday'],
  library: ['everyday'],
  fuel: ['everyday'],
  defibrillator: ['emergency'],
  hospital: ['emergency'],
};

/** Art als deutsches Wort für Karte, Liste und Suche */
export const KIND_LABELS: Record<string, string> = {
  restaurant: 'Restaurant',
  cafe: 'Café',
  bakery: 'Bäckerei',
  fast_food: 'Imbiss',
  ice_cream: 'Eisdiele',
  bar: 'Bar',
  biergarten: 'Biergarten',
  butcher: 'Metzgerei',
  supermarket: 'Supermarkt',
  chemist: 'Drogerie',
  books: 'Buchladen',
  florist: 'Blumenladen',
  clothes: 'Kleidung',
  doityourself: 'Baumarkt',
  shop: 'Laden',
  pharmacy: 'Apotheke',
  doctors: 'Arztpraxis',
  dentist: 'Zahnarztpraxis',
  physiotherapist: 'Physiotherapie',
  bank: 'Bank',
  atm: 'Geldautomat',
  post_office: 'Post',
  post_box: 'Briefkasten',
  parcel_locker: 'Packstation',
  glass_container: 'Glascontainer',
  toilets: 'Toilette',
  library: 'Bücherei',
  fuel: 'Tankstelle',
  defibrillator: 'Defibrillator',
  hospital: 'Krankenhaus',
};

/** Übrige Läden (kind shop) nach dem Wert von shop=* in OpenStreetMap */
export const SHOP_LABELS: Record<string, string> = {
  agrarian: 'Landhandel',
  beauty: 'Kosmetik',
  bed: 'Betten',
  beverages: 'Getränkemarkt',
  bicycle: 'Fahrradladen',
  car_parts: 'Autoteile',
  computer: 'Computerladen',
  convenience: 'Lebensmittelladen',
  dry_cleaning: 'Reinigung',
  electronics: 'Elektronik',
  furniture: 'Möbel',
  hairdresser: 'Friseur',
  hardware: 'Eisenwaren',
  hearing_aids: 'Hörgeräte',
  hobby: 'Hobbyladen',
  jewelry: 'Schmuck',
  mobile_phone: 'Handyladen',
  optician: 'Optiker',
  paint: 'Farben',
  perfumery: 'Parfümerie',
  pet: 'Tierbedarf',
  second_hand: 'Second-Hand',
  shoes: 'Schuhe',
  sports: 'Sport',
  stationery: 'Schreibwaren',
  tailor: 'Schneiderei',
  tattoo: 'Tattoostudio',
  tea: 'Tee',
  variety_store: 'Sonderposten',
};

export interface Poi {
  /** n…, w… oder r… mit der OSM-Nummer */
  id: string;
  kind: string;
  /** Wert von shop=* bei Art shop */
  detail: string | null;
  /** Name wie in OpenStreetMap; leer bei Briefkasten, Glascontainer und Co. */
  name: string;
  /** Meter der Stadt */
  x: number;
  z: number;
  address: string | null;
  /** opening_hours wie eingetragen */
  hours: string | null;
  /** check_date (JJJJ-MM-TT oder JJJJ-MM) */
  check: string | null;
  wheelchair: 'yes' | 'no' | 'limited' | null;
  phone: string | null;
  website: string | null;
  indoor: boolean;
  /** Supermarkt: Nummer des Eintrags in places-osm.json, dessen Schild der Filter ersetzt */
  place: number | null;
  /** Nur Defibrillator: Standortbeschreibung wörtlich aus OpenStreetMap */
  note: string | null;
  /** Nur Defibrillator: Tag der Bestätigung vor Ort (config.ts) */
  confirmed: string | null;
}

export function groupsOf(kind: string): readonly Group[] {
  return KIND_GROUPS[kind] ?? [];
}

export function inGroup(poi: Pick<Poi, 'kind'>, group: Group): boolean {
  return groupsOf(poi.kind).includes(group);
}

/** „Bäckerei“, bei übrigen Läden „Friseur“, sonst „Laden“ */
export function kindLabel(poi: Pick<Poi, 'kind' | 'detail'>): string {
  if (poi.kind === 'shop' && poi.detail !== null) {
    return SHOP_LABELS[poi.detail] ?? KIND_LABELS['shop'] ?? 'Laden';
  }
  return KIND_LABELS[poi.kind] ?? 'Ort';
}

/** Name wie eingetragen, ohne Namen die Art („Briefkasten“) */
export function poiName(poi: Pick<Poi, 'name' | 'kind' | 'detail'>): string {
  return poi.name === '' ? kindLabel(poi) : poi.name;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/**
 * Einträge der Datei als Orte. Unbekannte Arten und kaputte Einträge fallen weg. Defibrillatoren nur mit eingeschaltetem
 * Schalter und nur die bestätigten (config.ts); sonst erscheint keiner, nirgends.
 */
export function parsePois(
  file: unknown,
  defibrillators: { enabled: boolean; confirmed: readonly { id: string; date: string }[] } = { enabled: DEFIBRILLATORS_ENABLED, confirmed: CONFIRMED_DEFIBRILLATORS },
): Poi[] {
  const list = typeof file === 'object' && file !== null ? (file as { entries?: unknown }).entries : undefined;
  const confirmed = new Map(defibrillators.confirmed.map((entry) => [entry.id, entry.date]));
  const result: Poi[] = [];
  for (const entry of Array.isArray(list) ? (list as unknown[]) : []) {
    if (!Array.isArray(entry)) {
      continue;
    }
    const [id, kind, detail, name, x, z, address, hours, check, wheelchair, phone, website, indoor, place, note] = entry as unknown[];
    if (typeof id !== 'string' || typeof kind !== 'string' || groupsOf(kind).length === 0 || typeof name !== 'string' || typeof x !== 'number' || typeof z !== 'number') {
      continue;
    }
    if (kind === 'defibrillator' && (!defibrillators.enabled || !confirmed.has(id))) {
      continue;
    }
    const site = text(website);
    result.push({
      id,
      kind,
      detail: text(detail),
      name,
      x: x / 10,
      z: z / 10,
      address: text(address),
      hours: text(hours),
      check: text(check),
      wheelchair: wheelchair === 'yes' || wheelchair === 'no' || wheelchair === 'limited' ? wheelchair : null,
      phone: text(phone),
      website: site !== null && /^https?:\/\//.test(site) ? site : null,
      indoor: indoor === 1,
      place: typeof place === 'number' && Number.isInteger(place) && place >= 0 ? place : null,
      note: kind === 'defibrillator' ? text(note) : null,
      confirmed: kind === 'defibrillator' ? (confirmed.get(id) ?? null) : null,
    });
  }
  return result;
}

let cached: Promise<Poi[]> | null = null;

/** Lädt pois-osm.json einmal; ohne Netz gibt es keine Orte (und beim nächsten Mal einen neuen Versuch) */
export function loadPois(base = '/city', fetcher: typeof fetch = fetch): Promise<Poi[]> {
  cached ??= fetcher(`${base}/pois-osm.json`)
    .then((response) => (response.ok ? (response.json() as Promise<unknown>) : Promise.reject(new Error(`HTTP ${response.status}`))))
    .then((file) => parsePois(file))
    .catch(() => {
      cached = null;
      return [];
    });
  return cached;
}

/** Nur für Tests */
export function resetPois(): void {
  cached = null;
}
