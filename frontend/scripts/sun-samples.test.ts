// Stellen zum Nachprüfen an einem sonnigen Tag (docs/DECISIONS.md, „Wann habe ich Sonne?“): Zeiten mit Sonne, hinter
// Bäumen und im Schatten, gerechnet mit demselben Code wie im Browser. Von Hand in frontend/:
//   SUN_SAMPLES=1 npx vitest run scripts/sun-samples.test.ts
//   SUN_SAMPLES=all …   alle benannten Orte aus OpenStreetMap statt der drei gewählten
// Ohne SUN_SAMPLES wird die Ausgabe übersprungen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groundFromFiles } from '../src/engine/groundModel';
import { NIGHT, type Spot } from '../src/engine/shade/day';
import { periods, STATE_LABEL } from '../src/engine/shade/summary';
import { serveSun, type SunRequest, type SunResponse } from '../src/engine/shade/worker';
import { heightAt } from '../src/engine/terrain';
import { parsePlaces } from '../src/search/places';

const CITY = join(__dirname, '..', '..', 'public', 'city');
const file = (path: string): ArrayBuffer => {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
const fetcher = ((input: RequestInfo | URL) => Promise.resolve(new Response(file(String(input).replace(/^\/city\//, ''))))) as typeof fetch;

/** Die drei Stellen für Thorsten: Orte im Freien, die OpenStreetMap mit Namen führt */
const CHOSEN: readonly string[] = ['Seniorenfitnessplatz', 'Freizeitanlage Südwest', 'Spielplatz Wertachau'];
const DATES = [
  { year: 2027, month: 1, day: 15 },
  { year: 2027, month: 2, day: 15 },
  { year: 2027, month: 3, day: 15 },
];

describe.skipIf(process.env['SUN_SAMPLES'] === undefined)('sun samples', () => {
  it('prints the day at named places', async () => {
    const ground = groundFromFiles(file('terrain/lod2-terrain.dat'), file('osm/trains.bin'), file('osm/water.bin'));
    const places = parsePlaces(JSON.parse(readFileSync(join(CITY, 'places-osm.json'), 'utf8')) as { entries: unknown }).filter((place) => place.name !== '' && (process.env['SUN_SAMPLES'] === 'all' || CHOSEN.includes(place.name)));
    const posted: SunResponse[] = [];
    const receive = serveSun({ postMessage: (message) => posted.push(message) }, fetcher);
    const lines: string[] = [];
    let id = 0;
    for (const place of places) {
      const spot: Spot = { x: place.x, y: heightAt(ground, place.x, place.z), z: place.z, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' };
      lines.push(`${place.name} (${place.kind}; x ${place.x.toFixed(1)}, z ${place.z.toFixed(1)}, Boden ${spot.y.toFixed(1)} m)`);
      for (const date of DATES) {
        const request: SunRequest = { id: ++id, spot, date };
        await receive(request);
        const answer = posted[posted.length - 1];
        if (answer === undefined || !answer.ok) {
          throw new Error(`no answer for ${place.name}`);
        }
        const text = periods(answer)
          .filter((period) => period.state !== NIGHT)
          .map((period) => `${period.start}–${period.end} ${STATE_LABEL[period.state]}`)
          .join(', ');
        lines.push(`  ${date.day}.${date.month}.${date.year}: ${text}${answer.edge ? ' (Stadtrand)' : ''}`);
      }
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    expect(lines.length).toBeGreaterThan(0);
  });
});
