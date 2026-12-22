/**
 * Adresssuche über die zwei Adressdateien in public/city (docs/PLAN.md Phase 6): verzeiht Tippfehler, „str.“, „strasse“
 * und „straße“, Umlaute und Bindestriche. Rein, ohne Netz; die Dateien lädt loadAddresses().
 */

export interface AddressFile {
  format: number;
  set: 'lod2' | 'osm';
  attribution: string;
  streets: string[];
  /** [Straße, Nummer, x, z, Datensatz, i, j, Index] wie in scripts/city/FORMAT.md */
  entries: [number, string, number, number, 'lod2' | 'osm', number, number, number][];
}

export interface BuildingRef {
  set: 'lod2' | 'osm';
  i: number;
  j: number;
  index: number;
}

export interface Address {
  street: string;
  number: string;
  /** Mitte in Metern der Stadt */
  x: number;
  z: number;
  buildings: BuildingRef[];
  /** Woher die Adresse stammt, für die Namensnennung */
  sources: ('lod2' | 'osm')[];
}

export interface AddressIndex {
  addresses: Address[];
  streets: { name: string; key: string }[];
  attributions: Record<'lod2' | 'osm', string>;
}

/** „Augsburger Straße“ → „augsburgerstr“, „Hauptstr.“ → „hauptstr“, „Schäfflerweg“ → „schaefflerweg“ */
export function normalizeStreet(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/str(asse|\.)?(?=\s|-|$)/g, 'str')
    .replace(/[^a-z0-9]/g, '');
}

/** „12 A“ → „12a“ */
export function normalizeNumber(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

/** Nummer am Ende: „Hauptstr 12a“, „Hauptstr. 12 a“, „Hauptstr 3-5“ */
export function parseQuery(query: string): { street: string; number: string | null } {
  const match = /^(.*?)[\s,]+(\d+\s?[a-zA-Z]?(?:\s?[-/]\s?\d+\s?[a-zA-Z]?)?)\s*$/.exec(query.trim());
  if (match === null || (match[1] ?? '').trim() === '') {
    return { street: normalizeStreet(query), number: null };
  }
  return { street: normalizeStreet(match[1] ?? ''), number: normalizeNumber(match[2] ?? '') };
}

/** Editierabstand mit Vertauschung benachbarter Zeichen (optimal string alignment) */
export function distance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[] = new Array<number>(rows * cols).fill(0);
  const at = (i: number, j: number) => d[i * cols + j] ?? 0;
  for (let i = 0; i < rows; i++) d[i * cols] = i;
  for (let j = 0; j < cols; j++) d[j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, at(i - 2, j - 2) + 1);
      }
      d[i * cols + j] = value;
    }
  }
  return at(rows - 1, cols - 1);
}

/** Wie gut ein Straßenname passt; kleiner ist besser, null passt nicht */
function streetScore(query: string, key: string): number | null {
  if (query === '') {
    return null;
  }
  if (key === query) return 0;
  if (key.startsWith(query)) return 1;
  if (key.includes(query)) return 2;
  // Tippfehler: ein Fehler je angefangene fünf Zeichen, gegen den ganzen Namen und gegen den gleich langen Anfang
  const allowed = Math.max(1, Math.floor(query.length / 5));
  const best = Math.min(distance(query, key), distance(query, key.slice(0, query.length)) + 0.5);
  return best <= allowed ? 2 + best : null;
}

function numberValue(number: string): number {
  return Number.parseInt(number, 10);
}

export function buildIndex(files: AddressFile[]): AddressIndex {
  const byKey = new Map<string, Address>();
  const attributions = { lod2: '', osm: '' };
  for (const file of files) {
    attributions[file.set] = file.attribution;
    for (const [streetIndex, number, x, z, set, i, j, index] of file.entries) {
      const street = file.streets[streetIndex] ?? '';
      const key = `${street}\u0000${normalizeNumber(number)}`;
      let address = byKey.get(key);
      if (address === undefined) {
        address = { street, number, x: x / 10, z: z / 10, buildings: [], sources: [] };
        byKey.set(key, address);
      }
      if (!address.buildings.some((b) => b.set === set && b.i === i && b.j === j && b.index === index)) {
        address.buildings.push({ set, i, j, index });
      }
      if (!address.sources.includes(file.set)) {
        address.sources.push(file.set);
      }
    }
  }
  const addresses = [...byKey.values()].sort(
    (a, b) => a.street.localeCompare(b.street, 'de') || numberValue(a.number) - numberValue(b.number) || a.number.localeCompare(b.number),
  );
  const names = [...new Set(addresses.map((a) => a.street))];
  return { addresses, streets: names.map((name) => ({ name, key: normalizeStreet(name) })), attributions };
}

/** Bis zu limit Treffer, beste zuerst */
export function search(index: AddressIndex, query: string, limit = 8): Address[] {
  const parsed = parseQuery(query);
  const scores = new Map<string, number>();
  for (const street of index.streets) {
    const score = streetScore(parsed.street, street.key);
    if (score !== null) {
      scores.set(street.name, score);
    }
  }
  const hits: { address: Address; score: number }[] = [];
  for (const address of index.addresses) {
    const score = scores.get(address.street);
    if (score === undefined) {
      continue;
    }
    if (parsed.number === null) {
      hits.push({ address, score });
      continue;
    }
    const number = normalizeNumber(address.number);
    if (number === parsed.number) {
      hits.push({ address, score });
    } else if (number.startsWith(parsed.number)) {
      hits.push({ address, score: score + 0.25 });
    }
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map((hit) => hit.address);
}

/** Alle Adressen eines Gebäudes (ein Haus kann mehrere tragen, Haus und Anbau dieselbe) */
export function addressesOf(index: AddressIndex, ref: BuildingRef): Address[] {
  return index.addresses.filter((address) =>
    address.buildings.some((b) => b.set === ref.set && b.i === ref.i && b.j === ref.j && b.index === ref.index),
  );
}

/** Lädt beide Adressdateien; erst bei der ersten Suche (docs/PLAN.md Phase 2) */
export async function loadAddresses(base = '/city', fetcher: typeof fetch = fetch): Promise<AddressIndex> {
  const files = await Promise.all(
    ['addresses-lod2.json', 'addresses-osm.json'].map(async (name) => {
      const response = await fetcher(`${base}/${name}`);
      if (!response.ok) {
        throw new Error(`${name}: HTTP ${response.status}`);
      }
      return (await response.json()) as AddressFile;
    }),
  );
  return buildIndex(files);
}
