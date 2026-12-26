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

/**
 * Tafel oder Knopf über der Stadt. passing: nur vorübergehend offen (das Menü). Schilder darunter stehen so lange
 * nicht da, behalten aber ihren Platz in der Rechnung: Sonst rückten andere nach und sprängen beim Schließen zurück,
 * und der Überblick führe die Kamera in den Rest des Bilds (hiddenUnder, Engine.setBlocked).
 */
export interface Panel extends Rect {
  passing?: boolean;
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
  /**
   * Übersicht frei halten: Schilder ab Rang from (Haltestellen, Ladesäulen, Spielplätze) kommen mit Namen nur dazu,
   * solange weniger als max Schilder mit Namen stehen; ihr kleines Zeichen zählt nicht und darf bleiben. Höhere Ränge und das Schild mit Fokus zählen mit, werden aber nie begrenzt.
   * moving: Die Kamera bewegt sich. Dann bleibt, wer schon steht: Sonst käme und ginge ein Schild, sobald irgendwo
   * ein anderes den Rand der Bühne quert. Ruht die Kamera, gilt die Grenze wieder für alle.
   */
  crowd?: { from: number; max: number; moving?: boolean };
}

/** Höchstens so viele Schilder, bevor die niedrigen Ränge warten: etwa 12 am Desktop, 6 am Telefon */
export function crowdLimit(width: number, height: number): number {
  return Math.min(12, Math.max(6, Math.round((width * height) / 85_000)));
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
  const crowd = options.crowd;
  const standing = (sign: SignRequest): number => (previous.get(sign.key) == null ? 1 : 0);
  const ordered = [...signs].sort(
    (a, b) => Number(b.pinned === true) - Number(a.pinned === true) || a.rank - b.rank || standing(a) - standing(b) || a.depth - b.depth || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  const placed: Rect[] = [];
  // Schilder mit Namen, für die Grenze der Übersicht
  let named = 0;
  // Plätze wartender Schilder höheren Rangs: Ein neues Schild niedrigeren Rangs nimmt sie nicht. Sonst stünde es nur,
  // bis das wartende zurückkommt (es braucht 14 px Luft, das neue nur 6), und ginge gleich wieder: Flackern.
  const reserved: Rect[] = [];
  const result = new Map<string, Placement>();
  for (const sign of ordered) {
    const before = previous.get(sign.key);
    let chosen: Placement = null;
    let outside = true;
    const full = crowd !== undefined && sign.pinned !== true && !(crowd.moving === true && before != null) && sign.rank >= crowd.from && named >= crowd.max;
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
      // Am Rand der Bühne: Neu kommt ein Schild erst, wenn es ganz im Bild ist; es geht erst, wenn es ganz draußen ist.
      // Sonst blitzt ein Schild auf, das den Rand nur streift.
      if (stage !== undefined && before !== form && sign.pinned !== true && (rect.left < 0 || rect.top < 0 || rect.right > stage.width || rect.bottom > stage.height)) {
        continue;
      }
      const air = before === form ? keep : before === undefined ? gap : back;
      // Die Grenze gilt dem Schild mit Namen; das kleine Zeichen darf bleiben, wenn es Platz hat
      if (full && form === 'full') {
        continue;
      }
      const free = !blocked.some((other) => tooClose(rect, other, air)) && !placed.some((other) => tooClose(rect, other, air));
      if (sign.pinned === true || (free && !(before == null && reserved.some((other) => tooClose(rect, other, gap))))) {
        chosen = form;
        placed.push(rect);
        named += form === 'full' ? 1 : 0;
        break;
      }
    }
    if (!outside) {
      result.set(sign.key, chosen);
      const waiting = sign.full ?? sign.small;
      if (chosen === null && !full && waiting != null) {
        reserved.push(boxAt(sign, waiting));
      }
    }
  }
  return result;
}

/**
 * Schlüssel der gesetzten Schilder, die unter einer vorübergehenden Tafel (Panel.passing) liegen oder sie auf weniger
 * als gap Pixel berühren: Sie stehen nicht da, solange die Tafel offen ist. Ein Schild mit Fokus (pinned) bleibt.
 */
export function hiddenUnder(signs: readonly SignRequest[], placements: ReadonlyMap<string, Placement>, panels: readonly Rect[], gap = SIGN_GAP): Set<string> {
  const hidden = new Set<string>();
  if (panels.length === 0) {
    return hidden;
  }
  for (const sign of signs) {
    const placement = placements.get(sign.key);
    const box = placement == null ? null : sign[placement];
    if (box != null && sign.pinned !== true && panels.some((panel) => tooClose(boxAt(sign, box), panel, gap))) {
      hidden.add(sign.key);
    }
  }
  return hidden;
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
