/**
 * Gleichmäßiges Raster in der Ebene (x nach Osten, z nach Süden) und der Gang eines Strahls durch seine Zellen
 * (Amanatides und Woo). Rein, ohne WebGL; Grundlage der Schattenrechnung in „Wann habe ich Sonne?“.
 */
export interface Frame {
  x0: number;
  z0: number;
  /** Kantenlänge einer Zelle, Meter */
  cell: number;
  nx: number;
  nz: number;
}

/** Zelle eines Punkts; außerhalb des Rasters −1 */
export function cellOf(frame: Frame, x: number, z: number): number {
  const ix = Math.floor((x - frame.x0) / frame.cell);
  const iz = Math.floor((z - frame.z0) / frame.cell);
  return ix < 0 || iz < 0 || ix >= frame.nx || iz >= frame.nz ? -1 : iz * frame.nx + ix;
}

/**
 * Besucht der Reihe nach die Zellen, durch die der Strahl (ox, oz) + t · (dx, dz) für 0 ≤ t ≤ tMax läuft. visit bekommt
 * die Zelle und den Abschnitt [tEnter, tExit] darin; gibt es true zurück, endet der Gang (und walk gibt true zurück).
 */
export function walk(
  frame: Frame,
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  tMax: number,
  visit: (cell: number, tEnter: number, tExit: number) => boolean,
): boolean {
  const x1 = frame.x0 + frame.nx * frame.cell;
  const z1 = frame.z0 + frame.nz * frame.cell;
  let t0 = 0;
  let t1 = tMax;
  // Abschnitt des Strahls im Rechteck des Rasters
  for (const [o, d, low, high] of [
    [ox, dx, frame.x0, x1],
    [oz, dz, frame.z0, z1],
  ] as const) {
    if (d === 0) {
      if (o < low || o >= high) {
        return false;
      }
      continue;
    }
    const a = (low - o) / d;
    const b = (high - o) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 > t1) {
    return false;
  }
  let ix = Math.min(frame.nx - 1, Math.max(0, Math.floor((ox + dx * t0 - frame.x0) / frame.cell)));
  let iz = Math.min(frame.nz - 1, Math.max(0, Math.floor((oz + dz * t0 - frame.z0) / frame.cell)));
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const deltaX = dx === 0 ? Infinity : frame.cell / Math.abs(dx);
  const deltaZ = dz === 0 ? Infinity : frame.cell / Math.abs(dz);
  let nextX = dx === 0 ? Infinity : (frame.x0 + (ix + (dx > 0 ? 1 : 0)) * frame.cell - ox) / dx;
  let nextZ = dz === 0 ? Infinity : (frame.z0 + (iz + (dz > 0 ? 1 : 0)) * frame.cell - oz) / dz;
  let t = t0;
  for (;;) {
    const exit = Math.min(nextX, nextZ, t1);
    if (visit(iz * frame.nx + ix, t, exit)) {
      return true;
    }
    if (exit >= t1) {
      return false;
    }
    if (nextX <= nextZ) {
      ix += stepX;
      nextX += deltaX;
    } else {
      iz += stepZ;
      nextZ += deltaZ;
    }
    if (ix < 0 || iz < 0 || ix >= frame.nx || iz >= frame.nz) {
      return false;
    }
    t = exit;
  }
}

/** Dinge je Zelle: items[start[c] … start[c + 1]) sind die Nummern der Dinge in Zelle c */
export interface Bins {
  frame: Frame;
  start: Uint32Array;
  items: Uint32Array;
  /** Höchster Punkt aller Dinge der Zelle; ein Strahl darüber muss sie nicht prüfen */
  top: Float32Array;
  /** Höchster Punkt überhaupt */
  maxY: number;
}

/**
 * Sortiert count Dinge nach ihrem Rechteck in Zellen. box schreibt für Ding k [minX, minZ, maxX, maxZ, maxY] nach out.
 * null ohne Dinge.
 */
export function bin(count: number, cell: number, box: (k: number, out: Float64Array) => void): Bins | null {
  if (count === 0) {
    return null;
  }
  const boxes = new Float64Array(count * 5);
  const one = new Float64Array(5);
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let maxY = -Infinity;
  for (let k = 0; k < count; k++) {
    box(k, one);
    boxes.set(one, k * 5);
    minX = Math.min(minX, one[0] as number);
    minZ = Math.min(minZ, one[1] as number);
    maxX = Math.max(maxX, one[2] as number);
    maxZ = Math.max(maxZ, one[3] as number);
    maxY = Math.max(maxY, one[4] as number);
  }
  const frame: Frame = {
    x0: minX,
    z0: minZ,
    cell,
    nx: Math.max(1, Math.ceil((maxX - minX) / cell + 1e-9)),
    nz: Math.max(1, Math.ceil((maxZ - minZ) / cell + 1e-9)),
  };
  const cells = frame.nx * frame.nz;
  const column = (x: number) => Math.min(frame.nx - 1, Math.max(0, Math.floor((x - minX) / cell)));
  const row = (z: number) => Math.min(frame.nz - 1, Math.max(0, Math.floor((z - minZ) / cell)));
  const start = new Uint32Array(cells + 1);
  const top = new Float32Array(cells).fill(-Infinity);
  const each = (k: number, found: (c: number) => void) => {
    const c1 = column(boxes[k * 5 + 2] as number);
    const r1 = row(boxes[k * 5 + 3] as number);
    for (let r = row(boxes[k * 5 + 1] as number); r <= r1; r++) {
      for (let c = column(boxes[k * 5] as number); c <= c1; c++) {
        found(r * frame.nx + c);
      }
    }
  };
  for (let k = 0; k < count; k++) {
    const y = boxes[k * 5 + 4] as number;
    each(k, (c) => {
      start[c + 1] = (start[c + 1] as number) + 1;
      top[c] = Math.max(top[c] as number, y);
    });
  }
  for (let c = 0; c < cells; c++) {
    start[c + 1] = (start[c + 1] as number) + (start[c] as number);
  }
  const items = new Uint32Array(start[cells] as number);
  const filled = new Uint32Array(cells);
  for (let k = 0; k < count; k++) {
    each(k, (c) => {
      items[(start[c] as number) + (filled[c] as number)] = k;
      filled[c] = (filled[c] as number) + 1;
    });
  }
  return { frame, start, items, top, maxY };
}
