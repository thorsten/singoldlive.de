/**
 * „Fehler gefunden?“ ohne Zeichnen: was mitgeht, wie genau, und wie die Meldung als Formular oder als mailto aussieht.
 * Adressen gehen nie von selbst mit (docs/DECISIONS.md, Fehler melden): Ist ein Haus gewählt oder gemerkt, rundet der
 * Blickpunkt auf 100 m, und das Bild der Stadt ist nicht vorausgewählt, solange der eigene Schalter für die Adresse aus ist.
 */

/** Öffentliche Adresse aus dem Impressum: Ziel von „E-Mail schreiben“, wenn der Versand nicht eingerichtet ist */
export const CONTACT = 'thorsten@singoldlive.de';

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;
/** Grenzen des Servers (src/Report/ReportImage.php); der Browser verkleinert vorher auf diese Kante */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_MAX_EDGE = 2000;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Mindestens so lange zwischen Öffnen und Senden (src/Report/FormStamp.php) */
export const MIN_SECONDS = 3;
/** Ohne freigegebene Adresse: Blickpunkt auf so viele Meter gerundet */
export const COARSE_METRES = 100;

/** Woher das Formular kam: Menü oder die Karte eines Hauses, Orts oder einer Haltestelle */
export interface ReportOrigin {
  /** „Haus“, „Ort: Stadtbücherei“, „Haltestelle Bahnhof“; Adressen nie */
  about?: string;
  /** Meldung an OpenStreetMap für Öffnungszeiten und Namen eines Orts */
  osm?: string;
  /** Fokus nach dem Schließen; sonst das Element, das beim Öffnen den Fokus hatte */
  returnFocus?: HTMLElement | null;
}

export const REPORT_EVENT = 'singoldlive-report';

/** Öffnet das Formular (ReportDialog hört am window) */
export function openReport(origin: ReportOrigin = {}): void {
  window.dispatchEvent(new CustomEvent<ReportOrigin>(REPORT_EVENT, { detail: origin }));
}

/** Gewähltes Haus der Startseite, damit das Formular weiß, dass eins offen ist; null: keins */
let chosen: { address: string | null } | null = null;
export function setChosenHouse(house: { address: string | null } | null): void {
  chosen = house;
}
export function chosenHouse(): { address: string | null } | null {
  return chosen;
}

/** Blickpunkt der Kamera, wie ihn das Canvas der Stadt meldet (data-target, data-distance, data-azimuth) */
export interface CameraView {
  x: number;
  z: number;
  distance: number | null;
  azimuth: number | null;
}

export function readView(root: ParentNode = document): CameraView | null {
  const canvas = root.querySelector('canvas[data-target]');
  if (!(canvas instanceof HTMLElement)) {
    return null;
  }
  const [x, z] = (canvas.dataset['target'] ?? '').split(' ').map(Number);
  if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z)) {
    return null;
  }
  const number = (value: string | undefined) => (value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
  return { x, z, distance: number(canvas.dataset['distance']), azimuth: number(canvas.dataset['azimuth']) };
}

const METRES = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

const round = (value: number, step: number) => Math.round(value / step) * step + 0;

/** „x 300 m, z −200 m, Abstand 600 m, Blick nach 40° (auf 100 m gerundet)“ oder auf den Meter genau */
export function viewText(view: CameraView, exact: boolean): string {
  const step = exact ? 1 : COARSE_METRES;
  const parts = [`x ${METRES.format(round(view.x, step))} m`, `z ${METRES.format(round(view.z, step))} m`];
  if (view.distance !== null) {
    parts.push(`Abstand ${METRES.format(round(view.distance, step))} m`);
  }
  if (view.azimuth !== null) {
    parts.push(`Blick nach ${METRES.format(round(((view.azimuth % 360) + 360) % 360, exact ? 1 : 10))}°`);
  }
  return `${parts.join(', ')} (${exact ? 'auf den Meter genau' : `auf ${COARSE_METRES} m gerundet`})`;
}

const QUALITY: Record<string, string> = { low: 'niedrig', medium: 'mittel', high: 'hoch' };

/** Rohwerte für „Das wird mitgeschickt“; null, wo es nichts gibt (ohne 3D keine Kamera, keine Qualitätsstufe) */
export interface Environment {
  build: string | null;
  view: CameraView | null;
  screen: { width: number; height: number; ratio: number };
  browser: string;
  /** Stufe, die gerade zeichnet (data-quality am Canvas), und ob sie von Hand gewählt ist */
  quality: { level: string; fixed: boolean } | null;
  now: Date;
}

export interface ContextRow {
  key: 'version' | 'view' | 'screen' | 'browser' | 'quality' | 'time';
  label: string;
  value: string;
}

const TIME = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });

/** Genau die Zeilen, die das Formular zeigt und schickt; höchstens 200 Zeichen je Zeile wie auf dem Server */
export function contextRows(env: Environment, exactView: boolean): ContextRow[] {
  const ratio = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(env.screen.ratio);
  const rows: ContextRow[] = [
    { key: 'version', label: 'Version', value: env.build ?? 'unbekannt' },
    { key: 'view', label: 'Blickpunkt', value: env.view === null ? 'keine 3D-Ansicht' : viewText(env.view, exactView) },
    { key: 'screen', label: 'Bildschirm', value: `${env.screen.width} × ${env.screen.height} Pixel, Pixeldichte ${ratio}` },
    { key: 'browser', label: 'Browser', value: env.browser },
  ];
  if (env.quality !== null) {
    const level = QUALITY[env.quality.level] ?? env.quality.level;
    rows.push({ key: 'quality', label: 'Qualitätsstufe', value: env.quality.fixed ? `${level} (von Hand)` : `${level} (automatisch)` });
  }
  rows.push({ key: 'time', label: 'Zeitpunkt', value: `${TIME.format(env.now)} Uhr` });
  return rows.map((row) => ({ ...row, value: oneLine(row.value).slice(0, 200) }));
}

const oneLine = (text: string) => text.replace(/\p{Cc}+/gu, ' ').trim();

/** Was die Person eingegeben und gewählt hat */
export interface ReportDraft {
  message: string;
  name: string;
  email: string;
  about: string;
  /** nur gesetzt, wenn der Schalter „Adresse … mitschicken“ an ist */
  address: string | null;
  /** leer, wenn „Das wird mitgeschickt“ abgewählt ist */
  context: ContextRow[];
  token: string;
  /** verstecktes Feld; Menschen lassen es leer */
  trap: string;
}

/** Felder für POST /api/report (multipart/form-data, Feldnamen wie src/Report/ReportInput.php) */
export function formEntries(draft: ReportDraft): [string, string][] {
  const entries: [string, string][] = [
    ['message', draft.message.trim()],
    ['token', draft.token],
    ['website', draft.trap],
  ];
  const optional: [string, string][] = [
    ['name', oneLine(draft.name)],
    ['email', oneLine(draft.email)],
    ['about', oneLine(draft.about)],
    ['address', oneLine(draft.address ?? '')],
  ];
  entries.push(...optional.filter(([, value]) => value !== ''));
  for (const row of draft.context) {
    entries.push([`context_${row.key}`, row.value]);
  }
  return entries;
}

/** Dieselbe Meldung als E-Mail: wenn der Versand fehlt oder scheitert. Das Bild muss man dann selbst anhängen. */
export function mailtoHref(draft: Pick<ReportDraft, 'message' | 'about' | 'address' | 'context'>): string {
  const lines = [draft.message.trim(), ''];
  if (draft.about !== '') {
    lines.push(`Betrifft: ${draft.about}`);
  }
  if (draft.address !== null && draft.address !== '') {
    lines.push(`Adresse: ${draft.address}`);
  }
  for (const row of draft.context) {
    lines.push(`${row.label}: ${row.value}`);
  }
  const subject = `[SingoldLive] Fehler: ${draft.message.replace(/\s+/g, ' ').trim().slice(0, 60)}`;
  return `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n').trim())}`;
}

/** Breite und Höhe nach dem Verkleinern auf die längste Kante */
export function fitSize(width: number, height: number, edge: number = IMAGE_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Fehler eines Felds vor dem Senden, wie der Server sie nennt; null: in Ordnung */
export function messageError(message: string): string | null {
  const length = [...message.trim()].length;
  if (length === 0) {
    return 'Bitte beschreiben, was nicht stimmt.';
  }
  if (length < MESSAGE_MIN) {
    return `Bitte mindestens ${MESSAGE_MIN} Zeichen.`;
  }
  return length > MESSAGE_MAX ? 'Bitte höchstens 2 000 Zeichen.' : null;
}

export function emailError(email: string): string | null {
  const value = email.trim();
  if (value === '') {
    return null;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'Bitte eine gültige E-Mail-Adresse oder das Feld leer lassen.';
}

/** Antwort des Servers, auf das Nötige gebracht */
export type SendResult =
  | { kind: 'sent' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'failed'; message: string; token: string | null };

export function readAnswer(status: number, body: unknown): SendResult {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  if (status >= 200 && status < 300 && data['ok'] === true) {
    return { kind: 'sent' };
  }
  const errors = data['errors'];
  if (typeof errors === 'object' && errors !== null && Object.keys(errors).length > 0) {
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(errors)) {
      if (typeof value === 'string') {
        fields[key] = value;
      }
    }
    return { kind: 'invalid', errors: fields };
  }
  const message = typeof data['error'] === 'string' ? data['error'] : 'Die Meldung ließ sich gerade nicht verschicken.';
  return { kind: 'failed', message, token: typeof data['token'] === 'string' ? data['token'] : null };
}
