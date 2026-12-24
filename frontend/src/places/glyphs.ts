/**
 * Eigene, schlichte Zeichen für die Orte (24 × 24, nur currentColor): keine Logos, keine Markenfarben, kein Emoji.
 * Als SVG-Text, weil die Schilder in der Stadt reines HTML sind (engine/webgl/PoiSigns.ts) und die Karten dasselbe
 * Zeichen zeigen. Je Gruppe ein Zeichen, dazu eigene für Arten, die man auf einen Blick erkennen will.
 */
import type { Group } from './pois';

const svg = (body: string): string =>
  `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const GROUP_GLYPHS: Record<Group, string> = {
  // Messer und Gabel
  food: svg('<path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2.2 1.2-3.5 3.8-3.5 7v3H17"/>'),
  // Tasche
  shopping: svg('<path d="M5 8h14l-1 13H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
  // Kreuz
  health: svg('<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"/>'),
  // Haus
  everyday: svg('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>'),
  // Herz
  emergency: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>'),
};

const KIND_GLYPHS: Record<string, string> = {
  // Tasse
  cafe: svg('<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/>'),
  // Brotlaib
  bakery: svg('<path d="M4 15a8 6 0 0 1 16 0v2H4v-2Z"/><path d="M9 11v3M12 10v4M15 11v3"/>'),
  // Eis
  ice_cream: svg('<circle cx="12" cy="8" r="4.5"/><path d="M8 11l4 10 4-10"/>'),
  // Glas
  bar: svg('<path d="M5 4h14l-7 8-7-8ZM12 12v8M8 20h8"/>'),
  biergarten: svg('<path d="M6 6h9v13H6zM15 9h2.5a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5H15"/>'),
  // Umschlag
  post_box: svg('<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="m3.5 7 8.5 6 8.5-6"/>'),
  post_office: svg('<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="m3.5 7 8.5 6 8.5-6"/>'),
  // Fächer
  parcel_locker: svg('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 9h16M4 15h16M12 3v18"/>'),
  // Flasche
  glass_container: svg('<path d="M10 3h4v4l2 3v11H8V10l2-3V3Z"/>'),
  // Euro
  bank: svg('<path d="M17 6.5A6 6 0 1 0 17 17.5M4 10h9M4 14h9"/>'),
  atm: svg('<path d="M17 6.5A6 6 0 1 0 17 17.5M4 10h9M4 14h9"/>'),
  // Zapfsäule
  fuel: svg('<path d="M5 21V4h9v17M3 21h13M5 10h9M14 8l3 2v8a1.5 1.5 0 0 0 3 0V9l-3-3"/>'),
  // Buch
  library: svg('<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1V5ZM12 6v14"/>'),
  books: svg('<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1V5ZM12 6v14"/>'),
  // Zwei Figuren
  toilets: svg('<circle cx="7.5" cy="5" r="2"/><circle cx="16.5" cy="5" r="2"/><path d="M7.5 9v12M5 10h5v6H5zM16.5 9v12M14 16l2.5-7 2.5 7h-5Z"/>'),
  // Blume
  florist: svg('<circle cx="12" cy="9" r="2.5"/><path d="M12 6.5a3 3 0 1 1 2.6 4.4M12 6.5a3 3 0 1 0-2.6 4.4M12 21v-9.5"/>'),
  // H
  hospital: svg('<path d="M7 4v16M17 4v16M7 12h10"/>'),
  // Herz mit Blitz
  defibrillator: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/><path d="m13 8-3 4h4l-3 4"/>'),
  // Zahn
  dentist: svg('<path d="M7 4c2 0 3 1 5 1s3-1 5-1c2.5 0 3.5 3 2.5 6l-2 10c-.5 1.5-2 1.5-2.5 0L14 15h-4l-1 5c-.5 1.5-2 1.5-2.5 0l-2-10C3.5 7 4.5 4 7 4Z"/>'),
};

/** Zeichen einer Art; sonst das der ersten Gruppe */
export function glyphOf(kind: string, group: Group): string {
  return KIND_GLYPHS[kind] ?? GROUP_GLYPHS[group];
}

export function groupGlyph(group: Group): string {
  return GROUP_GLYPHS[group];
}
