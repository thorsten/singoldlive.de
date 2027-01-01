/**
 * Orte in der Suche (Kopf und „Anderer Weg“): versteht Art und Name, „Bäcker“, „Apotheke offen“, „Toilette“. Rein und
 * nur im Browser: Kein Suchtext wird gespeichert, protokolliert oder verschickt. Lädt mit pois-osm.json erst bei der
 * ersten Suche (eigenes Paket, components/house/EndpointField.tsx).
 */
import { normalizeStreet } from '../search/addressIndex';
import { GROUPS, groupsOf, kindLabel, loadPois, poiName, type Poi } from './pois';
import { isOpen, poiStatus } from './status';

/** Was die Trefferliste zeigt; mehr braucht die Startseite nicht */
export interface PoiHit {
  id: string;
  name: string;
  /** „Bäckerei, offen bis 18:00“; die Art entfällt, wenn sie schon der Name ist (Toilette) */
  detail: string;
  x: number;
  z: number;
}

/** Weitere Wörter je Art, so wie man sucht */
const SYNONYMS: Record<string, readonly string[]> = {
  restaurant: ['Essen', 'Gaststätte', 'Wirtshaus'],
  cafe: ['Cafe', 'Kaffee'],
  bakery: ['Bäcker', 'Brot', 'Brötchen'],
  fast_food: ['Schnellimbiss'],
  ice_cream: ['Eis'],
  bar: ['Kneipe'],
  butcher: ['Metzger', 'Fleischerei'],
  supermarket: ['Lebensmittel'],
  books: ['Buch', 'Bücher', 'Buchhandlung'],
  florist: ['Blumen'],
  clothes: ['Mode'],
  doctors: ['Arzt', 'Ärztin', 'Praxis', 'Hausarzt'],
  dentist: ['Zahnarzt', 'Zahnärztin'],
  physiotherapist: ['Physio', 'Krankengymnastik'],
  atm: ['Bankautomat', 'Geld'],
  post_box: ['Post'],
  parcel_locker: ['Paket'],
  glass_container: ['Altglas', 'Container'],
  toilets: ['WC', 'Klo'],
  library: ['Bibliothek'],
  fuel: ['Tanken'],
  hospital: ['Klinik'],
  defibrillator: ['Defi', 'AED'],
};

/** Wörter, die nur „gerade offen“ heißen */
const OPEN_WORDS = new Set(['offen', 'geoeffnet', 'jetzt', 'gerade']);
const OPEN_FILTER = new Set(['offen', 'geoeffnet']);

function haystack(poi: Poi): string[] {
  const groups = groupsOf(poi.kind).map((group) => GROUPS.find((entry) => entry.key === group)?.label ?? '');
  return [poi.name, kindLabel(poi), ...(SYNONYMS[poi.kind] ?? []), ...groups].map(normalizeStreet).filter((word) => word !== '');
}

/**
 * Orte zum Suchtext: jedes Wort muss in Name, Art, einem Wort der Art oder der Gruppe stecken. „offen“ (oder
 * „geöffnet“) beschränkt auf gerade offene; allein findet es nichts. Offene zuerst, dann nach Name.
 */
export function searchPois(pois: readonly Poi[], query: string, now: Date, limit = 6): PoiHit[] {
  const words = query
    .split(/\s+/)
    .map(normalizeStreet)
    .filter((word) => word.length > 0);
  const onlyOpen = words.some((word) => OPEN_FILTER.has(word));
  const keys = words.filter((word) => !OPEN_WORDS.has(word));
  if (keys.length === 0 || keys.join('').length < 2) {
    return [];
  }
  const found: { poi: Poi; open: boolean; label: string }[] = [];
  for (const poi of pois) {
    const words = haystack(poi);
    if (!keys.every((key) => words.some((word) => word.includes(key)))) {
      continue;
    }
    const status = poiStatus(poi, now);
    if (onlyOpen && !isOpen(status)) {
      continue;
    }
    found.push({ poi, open: isOpen(status), label: status.label });
  }
  return found
    .sort((a, b) => Number(b.open) - Number(a.open) || poiName(a.poi).localeCompare(poiName(b.poi), 'de'))
    .slice(0, limit)
    .map(({ poi, label }) => ({ id: poi.id, name: poiName(poi), detail: kindLabel(poi) === poiName(poi) ? label : `${kindLabel(poi)}, ${label}`, x: poi.x, z: poi.z }));
}

/** Lädt die Orte und gibt die Suche über sie zurück (für useSearch) */
export async function poiFinder(): Promise<{ find: (query: string, now: Date, limit?: number) => PoiHit[] }> {
  const pois = await loadPois();
  return { find: (query, now, limit) => searchPois(pois, query, now, limit) };
}
