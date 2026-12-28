import { describe, expect, it } from 'vitest';
import { bin, cellOf, walk, type Frame } from './grid';

const FRAME: Frame = { x0: 0, z0: 0, cell: 10, nx: 4, nz: 3 };

function cells(ox: number, oz: number, dx: number, dz: number, tMax: number): number[] {
  const seen: number[] = [];
  walk(FRAME, ox, oz, dx, dz, tMax, (cell) => {
    seen.push(cell);
    return false;
  });
  return seen;
}

describe('grid', () => {
  it('names the cell of a point and −1 outside', () => {
    expect(cellOf(FRAME, 5, 5)).toBe(0);
    expect(cellOf(FRAME, 35, 25)).toBe(11);
    expect(cellOf(FRAME, 40, 5)).toBe(-1);
    expect(cellOf(FRAME, -1, 5)).toBe(-1);
    expect(cellOf(FRAME, 5, 30)).toBe(-1);
  });

  it('walks the cells in the order the ray crosses them', () => {
    expect(cells(5, 5, 1, 0, 100)).toEqual([0, 1, 2, 3]);
    expect(cells(35, 25, -1, 0, 100)).toEqual([11, 10, 9, 8]);
    expect(cells(5, 5, 0, 1, 100)).toEqual([0, 4, 8]);
    // Schräg: erst nach Osten über die Kante, dann nach Süden
    expect(cells(5, 2, 1, 1, 100)).toEqual([0, 1, 5, 6, 10, 11]);
  });

  it('stops at the end of the ray and when the visitor says so', () => {
    expect(cells(5, 5, 1, 0, 12)).toEqual([0, 1]);
    const seen: number[] = [];
    expect(
      walk(FRAME, 5, 5, 1, 0, 100, (cell) => {
        seen.push(cell);
        return cell === 1;
      }),
    ).toBe(true);
    expect(seen).toEqual([0, 1]);
  });

  it('enters the grid from outside and misses it when the ray passes by', () => {
    expect(cells(-25, 15, 1, 0, 100)).toEqual([4, 5, 6, 7]);
    expect(cells(-25, 15, 1, 0, 20)).toEqual([]);
    expect(cells(-5, 5, 0, 1, 100)).toEqual([]);
    expect(cells(5, -5, 1, 0, 100)).toEqual([]);
    expect(cells(5, 5, 0, 0, 100)).toEqual([0]);
  });

  it('gives each cell the section of the ray inside it', () => {
    const sections: [number, number][] = [];
    walk(FRAME, 5, 5, 1, 0, 100, (_cell, enter, exit) => {
      sections.push([enter, exit]);
      return false;
    });
    expect(sections).toEqual([
      [0, 5],
      [5, 15],
      [15, 25],
      [25, 35],
    ]);
  });

  it('sorts things into every cell their box touches and keeps the highest point', () => {
    const boxes = [
      [0, 0, 5, 5, 3],
      [12, 0, 28, 5, 9],
      [30, 20, 31, 21, 1],
    ];
    const bins = bin(3, 10, (k, out) => out.set(boxes[k] as number[]));
    expect(bins?.frame).toEqual({ x0: 0, z0: 0, cell: 10, nx: 4, nz: 3 });
    const inCell = (c: number) => [...(bins?.items.subarray(bins.start[c], bins.start[c + 1]) ?? [])];
    expect(inCell(0)).toEqual([0]);
    expect(inCell(1)).toEqual([1]);
    expect(inCell(2)).toEqual([1]);
    expect(inCell(11)).toEqual([2]);
    expect(inCell(5)).toEqual([]);
    expect(bins?.top[1]).toBe(9);
    expect(bins?.top[5]).toBe(-Infinity);
    expect(bins?.maxY).toBe(9);
    expect(bin(0, 10, () => undefined)).toBeNull();
  });
});
