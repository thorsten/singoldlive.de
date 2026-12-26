/**
 * Welche Schilder stehen (data/raw/schilder/AUFTRAG.md), rein und ohne WebGL. Regel: Kein Schild überdeckt ein anderes,
 * keins liegt unter einer Tafel. Was keinen Platz hat, steht nicht da und kommt beim Heranzoomen. Gilt für alle Arten
 * gemeinsam (Ortsschilder, „Mein Haus“, Züge, Haltestellen, Ladesäulen, Filter „Orte“, Start und Ziel der Route).
 * Gezeichnet wird in engine/webgl/SignBoard.ts.
 */

/** Rechteck in Pixeln der Bühne */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Größe eines Schilds und wo sein Rechteck vom Bildpunkt aus beginnt (ox, oy: linke obere Ecke) */
export interface SignBox {
  w: number;
  h: number;
  ox: number;
  oy: number;
}

/** Rang, höchster zuerst (kleinste Zahl) */
export const RANK = {
  /** Mein Haus, Start und Ziel der Route, gerade gewähltes Schild */
  own: 1,
  /** Züge und Ausfall-Schild */
  train: 2,
  /** Schilder der offenen Ansicht (Filter „Orte“, Dächer, Ladesäulen) */
  view: 3,
  /** Bahnhof, St. Michael */
  centre: 4,
  /** Rathaus, Wasserturm, TSV-Sportgelände, Singold */
  town: 5,
  /** Bäder, Schulen, Sporthallen */
  public: 6,
  supermarket: 7,
  /** Haltestellen, Zeichen der Ladesäulen ohne offene Ansicht */
  stop: 8,
  playground: 9,
} as const;

export interface SignRequest {
  key: string;
  rank: number;
  /** Bildpunkt, an dem das Schild hängt */
  sx: number;
  sy: number;
  /** Abstand zur Kamera; bei gleichem Rang gewinnt das nähere */
  depth: number;
  /** Das Schild mit Aufschrift; null: Aus dieser Entfernung ist nur das kleine Zeichen gewünscht */
  full: SignBox | null;
  /** Kleines Zeichen (Haltestelle, Ladesäule): steht, wenn das Schild zu breit ist */
  small?: SignBox | null;
  /** Hat den Fokus der Tastatur: wird nie verborgen */
  pinned?: boolean;
}

/** In welcher Form ein Schild steht; null: verborgen */
export type Placement = 'full' | 'small' | null;

export interface LayoutOptions {
  /** Luft um ein Schild, das zum ersten Mal steht (Pixel) */
  gap?: number;
  /** Luft, mit der ein verborgenes Schild zurückkommt: mehr, damit an der Grenze nichts flackert */
  back?: number;
  /** Ein stehendes Schild bleibt, bis es so weit überdeckt wird (0: bis zur Berührung) */
  keep?: number;
  /** Größe der Bühne: Schilder ganz außerhalb zählen nicht */
  stage?: { width: number; height: number };
}

export const SIGN_GAP = 6;
export const SIGN_BACK = 14;

const boxAt = (sign: Pick<SignRequest, 'sx' | 'sy'>, box: SignBox): Rect => ({ left: sign.sx + box.ox, top: sign.sy + box.oy, right: sign.sx + box.ox + box.w, bottom: sign.sy + box.oy + box.h });

/** Liegen zwei Rechtecke näher als gap Pixel beieinander? Bei 0 zählt erst echte Überdeckung */
export function tooClose(a: Rect, b: Rect, gap: number): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

/**
 * Setzt die Schilder der Reihe nach: nach Rang, bei gleichem Rang erst die stehenden (ein stehendes Schild weicht nur
 * einem höheren Rang), dann das nähere, danach der Schlüssel. Jedes bekommt seinen Platz nur, wenn es weder ein schon
 * gesetztes Schild noch eine gesperrte Fläche (Tafeln, Knöpfe) berührt. previous: wie die Schilder zuletzt standen;
 * fehlt ein Schlüssel, war das Schild noch nie da. Ein stehendes Schild bleibt, bis es wirklich überdeckt wird; ein
 * verborgenes kommt erst mit mehr Luft zurück. Schilder ganz außerhalb der Bühne fehlen im Ergebnis.
 */
export function layoutSigns(
  signs: readonly SignRequest[],
  blocked: readonly Rect[],
  previous: ReadonlyMap<string, Placement> = new Map(),
  options: LayoutOptions = {},
): Map<string, Placement> {
  const gap = options.gap ?? SIGN_GAP;
  const back = options.back ?? SIGN_BACK;
  const keep = options.keep ?? 0;
  const stage = options.stage;
  const standing = (sign: SignRequest): number => (previous.get(sign.key) == null ? 1 : 0);
  const ordered = [...signs].sort(
    (a, b) => Number(b.pinned === true) - Number(a.pinned === true) || a.rank - b.rank || standing(a) - standing(b) || a.depth - b.depth || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  const placed: Rect[] = [];
  const result = new Map<string, Placement>();
  for (const sign of ordered) {
    const before = previous.get(sign.key);
    let chosen: Placement = null;
    let outside = true;
    for (const form of ['full', 'small'] as const) {
      const box = sign[form];
      if (box == null) {
        continue;
      }
      const rect = boxAt(sign, box);
      if (stage !== undefined && (rect.right <= 0 || rect.bottom <= 0 || rect.left >= stage.width || rect.top >= stage.height)) {
        continue;
      }
      outside = false;
      const air = before === form ? keep : before === undefined ? gap : back;
      if (sign.pinned === true || (!blocked.some((other) => tooClose(rect, other, air)) && !placed.some((other) => tooClose(rect, other, air)))) {
        chosen = form;
        placed.push(rect);
        break;
      }
    }
    if (!outside) {
      result.set(sign.key, chosen);
    }
  }
  return result;
}

/**
 * Größtes freies Rechteck der Bühne zwischen den Tafeln: Dorthin gehört der Überblick über Ladesäulen und Dächer.
 * Geprüft werden alle Rechtecke, deren Kanten an Bühne oder Tafeln liegen (wenige Tafeln, also wenige Kandidaten).
 */
export function largestFreeRect(stage: { width: number; height: number }, blocked: readonly Rect[]): Rect {
  const clip = (value: number, max: number) => Math.min(max, Math.max(0, value));
  const rects = blocked
    .map((rect) => ({ left: clip(rect.left, stage.width), top: clip(rect.top, stage.height), right: clip(rect.right, stage.width), bottom: clip(rect.bottom, stage.height) }))
    .filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
  const xs = [...new Set([0, stage.width, ...rects.flatMap((rect) => [rect.left, rect.right])])].sort((a, b) => a - b);
  const ys = [...new Set([0, stage.height, ...rects.flatMap((rect) => [rect.top, rect.bottom])])].sort((a, b) => a - b);
  let best: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
  let bestArea = 0;
  for (const [i, left] of xs.entries()) {
    for (const right of xs.slice(i + 1)) {
      for (const [j, top] of ys.entries()) {
        for (const bottom of ys.slice(j + 1)) {
          const area = (right - left) * (bottom - top);
          if (area > bestArea && !rects.some((rect) => rect.left < right && left < rect.right && rect.top < bottom && top < rect.bottom)) {
            best = { left, top, right, bottom };
            bestArea = area;
          }
        }
      }
    }
  }
  return best;
}
