// Fünf Routen zum Prüfen aus Ortskenntnis (docs/DECISIONS.md, „Wege zu Fuß und mit dem Rad“): Start, Ziel, Art, Länge,
// Dauer und Straßen, gerechnet mit demselben Code wie im Browser. Von Hand in frontend/:
//   ROUTE_SAMPLES=1 npx vitest run scripts/route-samples.test.ts
// Ohne ROUTE_SAMPLES wird die Ausgabe übersprungen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Mode } from '../src/engine/route/config';
import { decodePaths } from '../src/engine/route/graph';
import { planRoute } from '../src/engine/route/router';
import { durationText, lengthText } from '../src/engine/route/station';
import { platformTarget, type Endpoint } from '../src/engine/route/trip';
import { buildIndex, search, type AddressFile } from '../src/search/addressIndex';
import { parsePlaces } from '../src/search/places';

const CITY = join(__dirname, '..', '..', 'public', 'city');
const read = (name: string) => readFileSync(join(CITY, name));

describe.skipIf(process.env['ROUTE_SAMPLES'] !== '1')('route samples', () => {
  it('prints five routes', () => {
    const bytes = read('osm/paths.bin');
    const graph = decodePaths(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const index = buildIndex(['addresses-lod2.json', 'addresses-osm.json'].map((name) => JSON.parse(read(name).toString('utf8')) as AddressFile));
    const places = parsePlaces(JSON.parse(read('places-osm.json').toString('utf8')) as { entries: unknown });
    const address = (query: string): Endpoint => {
      const [hit] = search(index, query);
      if (hit === undefined) {
        throw new Error(`no address ${query}`);
      }
      return { label: `${hit.street} ${hit.number}`, x: hit.x, z: hit.z };
    };
    const place = (name: string): Endpoint => {
      const hit = places.find((p) => p.name === name);
      if (hit === undefined) {
        throw new Error(`no place ${name}`);
      }
      return { label: hit.name, x: hit.x, z: hit.z };
    };
    const platform = (direction: 'east' | 'west') => platformTarget(graph, direction) as Endpoint;
    const samples: [Endpoint, Endpoint, Mode][] = [
      [address('Augsburger Straße 1'), platform('east'), 'foot'],
      [{ label: 'Netzknoten am Bahnhof (440, −48)', x: 440, z: -48 }, { label: 'Punkt (−900, 900)', x: -900, z: 900 }, 'foot'],
      [address('Fuggerstraße 1'), place('Freibad Singoldwelle'), 'bike'],
      [place('Leonhard-Wagner-Welle'), platform('west'), 'foot'],
      [{ label: 'westlich des Bahnübergangs (300, 190)', x: 300, z: 190 }, { label: 'östlich davon (345, 215)', x: 345, z: 215 }, 'bike'],
    ];
    const lines: string[] = [];
    samples.forEach(([from, to, mode], k) => {
      const result = planRoute(graph, mode, from, to);
      lines.push(`${k + 1}. ${from.label} → ${to.label} (${mode === 'foot' ? 'zu Fuß' : 'Rad'})`);
      if (result.status !== 'ok') {
        lines.push(`   ${JSON.stringify(result)}`);
        return;
      }
      const { route } = result;
      lines.push(`   ${lengthText(route.length)} (${Math.round(route.length)} m), ${durationText(route.duration)}, Luftlinie ${Math.round(Math.hypot(to.x - from.x, to.z - from.z))} m`);
      lines.push(`   ${route.directions.map((d) => (d.length > 0 ? `${d.text} ${d.length} m` : d.text)).join(' → ')}`);
      expect(route.length).toBeGreaterThan(0);
    });
    console.log(lines.join('\n'));
  });
});
