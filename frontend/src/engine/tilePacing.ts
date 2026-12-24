/**
 * Takt des Nachladens ohne WebGL (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md): Es sind immer gleich viele
 * Kacheln unterwegs, und sobald eine fertig ist, startet die nächste. Was der Worker liefert, kommt in Stücken in die
 * Szene, je Bild nur so viel, wie das Zeitbudget erlaubt: Bei einem Flug ruckelt nichts.
 */

/** So viele Kacheln sind gleichzeitig unterwegs (Abruf und Bau im Worker); gemessen mit 6, 8 und 12 */
export const PARALLEL = 8;

/** Zeit je Bild für das Einfügen, solange sich das Bild bewegt (Flug, Ziehen, Zug, Route), in Millisekunden */
export const BUDGET_MOVING = 4;
/** Steht das Bild, fällt ein spätes Bild nicht auf: mehr Zeit, damit die Stadt schneller da ist */
export const BUDGET_RESTING = 12;

/**
 * Beim Start, solange das Standbild über der Stadt liegt: Ein spätes Bild sieht niemand, und wo nur wenige Bilder je
 * Sekunde entstehen (langsames Gerät, Software-Rendering), bestimmt sonst das Budget, wann die Stadt da ist.
 */
export const BUDGET_COVERED = 32;

/** Die nächsten Kacheln der Reihenfolge, bis wieder parallel viele unterwegs sind */
export function refill<T>(order: readonly T[], running: number, parallel: number = PARALLEL): T[] {
  return order.slice(0, Math.max(0, Math.floor(parallel) - running));
}

/** Zeitbudget des Einfügens für das nächste Bild; covered: Das Standbild liegt noch über der Stadt */
export function insertBudget(moving: boolean, covered = false): number {
  if (covered) {
    return BUDGET_COVERED;
  }
  return moving ? BUDGET_MOVING : BUDGET_RESTING;
}

/**
 * Arbeit in kleinen Schritten (ein Netz einer Kachel je Schritt), der Reihe nach. run() arbeitet, bis das Budget
 * verbraucht ist, aber immer mindestens einen Schritt: Sonst käme bei einem zu kleinen Budget nie etwas an.
 */
export class StepQueue {
  private steps: (() => void)[] = [];
  /** Längster einzelner Lauf in Millisekunden, für Tests und Messungen */
  longest = 0;
  /** Längster einzelner Schritt in Millisekunden: Um so viel kann ein Lauf sein Budget höchstens überziehen */
  longestStep = 0;

  get length(): number {
    return this.steps.length;
  }

  push(...steps: (() => void)[]): void {
    this.steps.push(...steps);
  }

  /** Liefert, wie viele Schritte gelaufen sind */
  run(budgetMs: number, now: () => number = () => performance.now()): number {
    const started = now();
    let done = 0;
    let last = started;
    while (this.steps.length > 0) {
      (this.steps.shift() as () => void)();
      done += 1;
      const time = now();
      this.longestStep = Math.max(this.longestStep, time - last);
      last = time;
      if (time - started >= budgetMs) {
        break;
      }
    }
    if (done > 0) {
      this.longest = Math.max(this.longest, now() - started);
    }
    return done;
  }

  clear(): void {
    this.steps = [];
  }
}
