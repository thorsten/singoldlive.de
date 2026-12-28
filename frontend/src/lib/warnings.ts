import type { WarningItem, WarningsBlock } from '../api/types';
import { clock } from './format';

/** Was die Seite sagt, wenn sie nicht weiß, ob eine Warnung gilt. Nie „keine Warnung“ (data/raw/warnungen/AUFTRAG.md) */
export const UNAVAILABLE = 'Wetterwarnungen gerade nicht abrufbar.';
export const DWD_WARNINGS = 'https://www.dwd.de/warnungen';
export const ATTRIBUTION = 'Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0';

/**
 * Was die Oberfläche von den Wetterwarnungen zeigt, aus dem Block „warnings“ von /api/live und der Uhr des Browsers.
 * - none: frischer Abruf ohne Warnung. Nur dann steht „Keine amtliche Wetterwarnung“.
 * - active: mindestens eine Warnung gilt oder beginnt noch.
 * - unknown: Block fehlt, Abruf zu alt oder Antwort alt. Dann „gerade nicht abrufbar“ mit Link zum DWD; Warnungen
 *   des letzten Abrufs, die nach eigener Zeit noch gelten, stehen weiter im Band (note sagt, dass der Stand alt ist).
 */
export interface WarningView {
  state: 'none' | 'active' | 'unknown';
  /** Höchste Stufe zuerst, wie das Backend sortiert; ohne Abgelaufene */
  items: WarningItem[];
  top: WarningItem | null;
  /** Wie viele außer der ersten */
  more: number;
  /** Ab der Schwelle des Backends („Severe“): bleibt bei „Nur Stadt“ stehen und meldet sich als role="alert" */
  prominent: boolean;
  /** Ein Satz für die Karte „Himmel“ und die Textfassung */
  text: string;
  note: string | null;
  /** Alle Warnungen beim DWD */
  url: string;
  attribution: string;
  updatedAt: string | null;
}

const UNKNOWN: WarningView = {
  state: 'unknown',
  items: [],
  top: null,
  more: 0,
  prominent: false,
  text: UNAVAILABLE,
  note: null,
  url: DWD_WARNINGS,
  attribution: ATTRIBUTION,
  updatedAt: null,
};

/** Abgelaufen nach der Uhr des Browsers: Die Antwort ist bis zu einer Minute alt, ohne Netz noch älter */
function expired(item: WarningItem, now: number): boolean {
  const end = item.expires === null ? Number.NaN : Date.parse(item.expires);
  return Number.isFinite(end) && end <= now;
}

function sentence(count: number, updatedAt: string): string {
  const what = count === 1 ? 'Eine amtliche Wetterwarnung' : `${count} amtliche Wetterwarnungen`;
  return `${what} für Schwabmünchen. Stand ${clock(updatedAt)} Uhr.`;
}

export function warningView(block: WarningsBlock | undefined, now: number): WarningView {
  if (block === undefined) {
    return UNKNOWN;
  }
  const items = block.items.filter((item) => !expired(item, now));
  const top = items[0] ?? null;
  const base = { items, top, more: Math.max(0, items.length - 1), url: block.url, attribution: block.attribution, updatedAt: block.updatedAt };
  const prominent = top !== null && top.level >= block.prominentLevel;
  if (block.stale || block.state === 'unknown' || block.updatedAt === null) {
    return { ...base, state: 'unknown', prominent, text: UNAVAILABLE, note: top === null ? null : block.staleNote };
  }
  if (top === null) {
    // Frisch und leer: „Keine amtliche Wetterwarnung“. Sind dagegen alle Warnungen der Antwort inzwischen abgelaufen,
    // weiß die Seite bis zur nächsten Antwort nicht, ob eine neue gilt
    return block.state === 'none'
      ? { ...base, state: 'none', prominent: false, text: block.text, note: null }
      : { ...base, state: 'unknown', prominent: false, text: 'Die letzte Warnung ist abgelaufen. Der neue Stand folgt mit dem nächsten Abruf.', note: null };
  }
  return { ...base, state: 'active', prominent, text: items.length === block.items.length ? block.text : sentence(items.length, block.updatedAt), note: null };
}

/** Zweite Zeile des Bands: „Stufe 1 von 4 · bis Dienstag 04:00 Uhr · und 2 weitere“ */
export function bandLine(view: WarningView): string {
  if (view.top === null) {
    return '';
  }
  return [view.top.levelText, view.top.period, ...(view.more > 0 ? [`und ${view.more} weitere`] : []), ...(view.note === null ? [] : [view.note])].join(' · ');
}

/**
 * Was ein Screenreader beim Erscheinen hört: die Überschrift der Warnung und wie viele es außerdem gibt. Ohne Zeiten
 * und ohne Stand, damit sich der Text nicht bei jedem Abruf ändert und neu vorgelesen wird.
 */
export function announcement(view: WarningView): string {
  return view.top === null ? '' : `${view.top.headline}${view.more > 0 ? ` und ${view.more} weitere` : ''}`;
}
