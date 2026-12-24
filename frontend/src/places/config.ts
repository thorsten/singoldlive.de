/**
 * Schalter und feste Angaben des Filters „Orte“ (data/raw/offen/AUFTRAG.md, docs/DECISIONS.md). Was hier steht, prüft
 * der Betreiber von Hand; die Seite erfindet nichts dazu.
 */

/**
 * Defibrillatoren erscheinen erst, wenn der Betreiber sie vor Ort bestätigt hat. Bis dahin steht keiner auf der Karte,
 * in der Liste oder in der Suche. Mit true erscheinen nur die Geräte aus CONFIRMED_DEFIBRILLATORS.
 */
export const DEFIBRILLATORS_ENABLED: boolean = false;

/** Vor Ort bestätigte Defibrillatoren: OSM-Nummer wie in pois-osm.json (n…) und Tag der Prüfung (JJJJ-MM-TT) */
export const CONFIRMED_DEFIBRILLATORS: readonly { id: string; date: string }[] = [];

/**
 * Offizieller Notdienst-Finder der Apotheken. Adresse und Nummer kommen erst hierher, wenn sie auf der offiziellen
 * Seite geprüft sind; solange sie null sind, steht nur der Hinweis als Text da.
 */
export const PHARMACY_FINDER: { name: string; url: string | null; phone: string | null; checked: string | null } = {
  name: 'Notdienstsuche der Bayerischen Landesapothekerkammer',
  url: null,
  phone: null,
  checked: null,
};

/** Stand des Kartenauszugs, aus dem pois-osm.json gebaut ist (scripts/city, Prüfbericht) */
export const OSM_EXTRACT = '2026-12-22';

/** Höchstens so viele Schilder gleichzeitig in der Stadt */
export const MAX_SIGNS = 40;

/** Schilder, die näher als so viele Pixel beieinander stehen, fasst die Stadt zusammen („5 offen“) */
export const CLUSTER_PX = 56;
