import type { BuildingPick, PickedPlant } from '../../engine/pick';
import type { Endpoint } from '../../engine/route/trip';
import { loadAddresses, type Address, type AddressIndex, type BuildingRef } from '../../search/addressIndex';

/**
 * Das gewählte Haus, egal ob gesucht, angeklickt oder über das Schild „Mein Haus“ geöffnet: eine Karte, ein Zustand
 * (docs/DESIGN.md, Hauskarte). Adressen und Höhe kommen nach und nach: null heißt „noch nicht geladen“.
 */
export interface ChosenHouse {
  /** Gebäude wie in den Adressdateien; das erste ist das angeklickte oder das höchste der Adresse */
  buildings: BuildingRef[];
  /** Meter der Stadt; bei einem Klick die Stelle des Klicks, sonst die Mitte der Adresse */
  x: number;
  z: number;
  /** null: noch nicht geladen; leer: Haus ohne Adresse */
  addresses: Address[] | null;
  /** null: noch nicht geladen; 'none': keine Kachel lieferte eine Höhe */
  height: { height: number; estimated: boolean } | 'none' | null;
  /** Anlagen aus /api/plants auf diesem Dach (nur beim Klick bekannt) */
  plants: PickedPlant[];
}

export type HouseView = 'start' | 'station' | 'route' | 'solar';

export function fromAddress(address: Address): ChosenHouse {
  return { buildings: address.buildings, x: address.x, z: address.z, addresses: [address], height: null, plants: [] };
}

export function fromPick(pick: BuildingPick): ChosenHouse {
  const { set, i, j, index } = pick;
  return {
    buildings: [{ set, i, j, index }],
    x: pick.x ?? Number.NaN,
    z: pick.z ?? Number.NaN,
    addresses: null,
    height: { height: pick.height, estimated: pick.estimated },
    plants: pick.plants ?? [],
  };
}

const sameRef = (a: BuildingRef, b: BuildingRef) => a.set === b.set && a.i === b.i && a.j === b.j && a.index === b.index;

/** Dasselbe Haus? Gleiches Gebäude oder gleiche erste Adresse */
export function sameHouse(a: { buildings: readonly BuildingRef[]; addresses?: Address[] | null }, b: { buildings: readonly BuildingRef[]; street?: string; number?: string }): boolean {
  if (a.buildings.some((ref) => b.buildings.some((other) => sameRef(ref, other)))) {
    return true;
  }
  const first = a.addresses?.[0];
  return first !== undefined && b.street !== undefined && first.street === b.street && first.number === b.number;
}

const HEIGHT = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** „Hermann-Hesse-Straße 16“, „Hauptstraße 1 und 2 weitere“, „Haus ohne Adresse“ oder „Haus“ (lädt noch) */
export function houseTitle(house: ChosenHouse): string {
  const list = house.addresses;
  if (list === null) {
    return 'Haus';
  }
  const first = list[0];
  if (first === undefined) {
    return 'Haus ohne Adresse';
  }
  const name = `${first.street} ${first.number}`;
  return list.length === 1 ? name : `${name} und ${list.length - 1} ${list.length === 2 ? 'weitere' : 'weitere'}`;
}

/** „Mein Haus · 8,6 m hoch“, „etwa 7,0 m hoch (geschätzt)“; null, solange die Höhe lädt */
export function heightLine(house: ChosenHouse, home: boolean): string | null {
  const { height } = house;
  if (height === null) {
    return home ? 'Mein Haus' : null;
  }
  const text = height === 'none' ? 'Höhe unbekannt' : height.estimated ? `etwa ${HEIGHT.format(height.height)} m hoch (geschätzt)` : `${HEIGHT.format(height.height)} m hoch`;
  return home ? `Mein Haus · ${text}` : text;
}

/** Start oder Ziel eines Wegs; null, solange weder Adresse noch Klickstelle bekannt sind */
export function houseEndpoint(house: ChosenHouse): Endpoint | null {
  const first = house.addresses?.[0];
  if (first !== undefined) {
    return { label: houseTitle(house), x: first.x, z: first.z };
  }
  return Number.isFinite(house.x) && Number.isFinite(house.z) && house.addresses !== null ? { label: houseTitle(house), x: house.x, z: house.z } : null;
}

/** Woher die Adresse stammt, passend zur Quelle (nur OSM, nur Vermessungsverwaltung oder beides) */
export const ADDRESS_SOURCE: Record<'lod2' | 'osm', string> = {
  lod2: 'Bayerische Vermessungsverwaltung',
  osm: '© OpenStreetMap-Mitwirkende',
};

export function addressSource(house: ChosenHouse): string | null {
  // Die Quellenzeile der Seite nennt die Vermessungsverwaltung schon; eine Adresse aus OSM nennt die Karte selbst
  const sources = [...new Set((house.addresses ?? []).flatMap((address) => address.sources))].sort();
  return sources.includes('osm') ? `Adresse: ${sources.map((source) => ADDRESS_SOURCE[source]).join(', ')}` : null;
}

/** Adressdateien nur einmal laden, erst wenn sie jemand braucht (Klick, Suche, Weg) */
let shared: Promise<AddressIndex> | null = null;
export function addresses(): Promise<AddressIndex> {
  shared ??= loadAddresses().catch((error: unknown) => {
    shared = null;
    throw error;
  });
  return shared;
}

/** Nur für Tests: Zwischenspeicher leeren */
export function resetAddressCache(): void {
  shared = null;
}
