import { describe, expect, it } from 'vitest';
import { BUDGET_COVERED, BUDGET_MOVING, BUDGET_RESTING, insertBudget, PARALLEL, refill, StepQueue } from './tilePacing';

describe('refill', () => {
  it('keeps a fixed number of tiles under way', () => {
    const order = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    expect(refill(order, 0)).toHaveLength(PARALLEL);
    expect(refill(order, 0, 4)).toEqual(['a', 'b', 'c', 'd']);
    // Eine ist fertig geworden: genau eine rückt nach, die nächste der Reihenfolge
    expect(refill(order, 3, 4)).toEqual(['a']);
    expect(refill(order, 4, 4)).toEqual([]);
    expect(refill(order, 9, 4)).toEqual([]);
    expect(refill(['a'], 0, 4)).toEqual(['a']);
  });
});

describe('insertBudget', () => {
  it('allows at most 4 ms per frame while the picture moves', () => {
    expect(insertBudget(true)).toBe(BUDGET_MOVING);
    expect(BUDGET_MOVING).toBeLessThanOrEqual(4);
    expect(insertBudget(false)).toBe(BUDGET_RESTING);
    // Unter dem Standbild beim Start zählt nur, wann die Stadt da ist
    expect(insertBudget(false, true)).toBe(BUDGET_COVERED);
    expect(insertBudget(true, true)).toBe(BUDGET_COVERED);
    expect(BUDGET_COVERED).toBeGreaterThan(BUDGET_RESTING);
  });
});

describe('StepQueue', () => {
  /** Uhr, die mit jedem Schritt um seine Dauer weiterläuft */
  const setup = (durations: number[]) => {
    let time = 0;
    const ran: number[] = [];
    const queue = new StepQueue();
    queue.push(
      ...durations.map((duration, index) => () => {
        time += duration;
        ran.push(index);
      }),
    );
    return { queue, ran, now: () => time };
  };

  it('stops when the budget of the frame is used up and goes on in the next', () => {
    const { queue, ran, now } = setup([1, 1, 1, 1, 1, 1, 1]);
    expect(queue.run(4, now)).toBe(4);
    expect(ran).toEqual([0, 1, 2, 3]);
    expect(queue.length).toBe(3);
    expect(queue.run(4, now)).toBe(3);
    expect(ran).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(queue.run(4, now)).toBe(0);
    expect(queue.longest).toBe(4);
    expect(queue.longestStep).toBe(1);
  });

  it('runs at least one step, however long it takes', () => {
    const { queue, ran, now } = setup([9, 1]);
    expect(queue.run(4, now)).toBe(1);
    expect(ran).toEqual([0]);
    expect(queue.longest).toBe(9);
    expect(queue.longestStep).toBe(9);
    expect(queue.run(0, now)).toBe(1);
    expect(queue.length).toBe(0);
  });

  it('drops what is left', () => {
    const { queue, ran } = setup([1, 1]);
    queue.clear();
    expect(queue.run(4)).toBe(0);
    expect(ran).toEqual([]);
    expect(queue.longest).toBe(0);
  });
});
