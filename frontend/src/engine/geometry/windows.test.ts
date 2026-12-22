import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from '../decode';
import { windowGlow } from '../sun';
import { MeshBuilder, seeded, type MeshData } from './meshBuilder';
import { buildTileGeometry } from './tileGeometry';
import { LIT_SHARE, lod2WallWindows, windowRow, type WindowParts } from './windows';

function parts(): WindowParts {
  return { dark: new MeshBuilder(), lit: new MeshBuilder() };
}

/** Normale (normiert) des ersten Dreiecks */
function firstNormal(mesh: MeshData): [number, number, number] {
  const p = mesh.position;
  const u = [(p[3] ?? 0) - (p[0] ?? 0), (p[4] ?? 0) - (p[1] ?? 0), (p[5] ?? 0) - (p[2] ?? 0)];
  const v = [(p[6] ?? 0) - (p[0] ?? 0), (p[7] ?? 0) - (p[1] ?? 0), (p[8] ?? 0) - (p[2] ?? 0)];
  const n: [number, number, number] = [
    (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
    (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
    (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
  ];
  const length = Math.hypot(...n) || 1;
  return [n[0] / length, n[1] / length, n[2] / length];
}

const count = (w: WindowParts) => (w.dark.triangles + w.lit.triangles) / 2;

describe('windows', () => {
  it('puts a row per storey along the wall, facing out and in front of it', () => {
    const w = parts();
    // Wand 20 m entlang x bei z = 0, außen ist −z; drei Stockwerke
    const always = () => 0.5;
    const drawn = windowRow(w, [0, 0], [20, 0], [0, -1], 0, 9, always);
    // (20 − 1,5) / 3,4 → 5 Fenster je Reihe; Stockwerke bei 1,3, 4,2 und 7,1 (8,7 < 9)
    expect(drawn).toBe(15);
    expect(count(w)).toBe(15);
    const mesh = w.dark.build() as MeshData;
    expect(firstNormal(mesh)[2]).toBeCloseTo(-1, 6);
    for (let k = 2; k < mesh.position.length; k += 3) {
      expect(mesh.position[k]).toBeCloseTo(-0.1, 6);
    }
    // 0,5 ≥ Anteil der hellen Fenster: alle bleiben dunkel
    expect(w.lit.build()).toBeNull();
  });

  it('skips short walls and leaves gaps', () => {
    expect(windowRow(parts(), [0, 0], [4, 0], [0, 1], 0, 9, () => 0.5)).toBe(0);
    const w = parts();
    // Erste Zahl entscheidet über die Lücke, zweite über das Licht
    let k = 0;
    const sequence = [0.05, 0.9, 0.1];
    expect(windowRow(w, [0, 0], [6, 0], [0, 1], 0, 3.5, () => sequence[k++ % 3] ?? 0)).toBe(0);
    expect(windowRow(parts(), [0, 0], [6, 0], [0, 1], 0, 3.5, () => 0.2)).toBe(1);
    const lit = parts();
    windowRow(lit, [0, 0], [6, 0], [0, 1], 0, 3.5, () => LIT_SHARE / 2);
    expect(lit.lit.triangles).toBe(2);
  });

  it('places windows on an official wall up to the eave and in a high gable', () => {
    const random = seeded(1, 2);
    // Giebelwand 10 m breit in der Ebene x = 0, Traufe 6 m, First 11 m, außen +x
    const gable = [
      [0, 0, 0],
      [0, 0, 10],
      [0, 6, 10],
      [0, 11, 5],
      [0, 6, 0],
    ] as const;
    const w = parts();
    lod2WallWindows(w, gable, [1, 0, 0], 72.5, random);
    const all = [w.dark.build(), w.lit.build()].filter((m): m is MeshData => m !== null);
    const xs = all.flatMap((m) => [...m.position].filter((_, i) => i % 3 === 0));
    expect(xs.every((x) => Math.abs(x - 0.1) < 1e-6)).toBe(true);
    const ys = all.flatMap((m) => [...m.position].filter((_, i) => i % 3 === 1));
    // Reihe im Giebel über der Traufe
    expect(Math.max(...ys)).toBeGreaterThan(6);
    expect(count(w)).toBeGreaterThan(2);

    const none = parts();
    lod2WallWindows(none, gable, [1, 0, 0], 5, random);
    lod2WallWindows(none, gable, [0, 1, 0], 72.5, random);
    lod2WallWindows(none, [[0, 0, 0], [0, 0, 2], [0, 6, 2], [0, 6, 0]], [1, 0, 0], 12, random);
    expect(count(none)).toBe(0);
  });

  it('builds windows on the tiles, the same twice and some of them lit', () => {
    const bytes = readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'city', 'lod2', 'x-1z-1.bin'));
    const tile = () => decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const a = buildTileGeometry(tile());
    const b = buildTileGeometry(tile());
    const dark = (a.windows as MeshData).position.length / 18;
    const lit = (a.litWindows as MeshData).position.length / 18;
    expect(dark + lit).toBeGreaterThan(1000);
    expect(lit / (dark + lit)).toBeGreaterThan(LIT_SHARE - 0.05);
    expect(lit / (dark + lit)).toBeLessThan(LIT_SHARE + 0.05);
    expect(a.litWindows?.position).toEqual(b.litWindows?.position);
  });
});

describe('windowGlow', () => {
  it('is dark by day, full after civil dusk and rises in between', () => {
    expect(windowGlow(30)).toBe(0);
    expect(windowGlow(2)).toBe(0);
    expect(windowGlow(-6)).toBe(1);
    expect(windowGlow(-20)).toBe(1);
    expect(windowGlow(-2)).toBeCloseTo(0.5, 6);
  });
});
