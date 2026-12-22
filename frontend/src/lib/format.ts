/** Zeiten und Zahlen für die Seite, immer in Ortszeit Schwabmünchen */

const ZONE = 'Europe/Berlin';

/** ISO-Zeitpunkt → "19:29" */
export function clock(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** ISO-Zeitpunkt → "22.12., 19:29" */
export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** Liest Daten, die der Server als JSON ins erste HTML geschrieben hat (templates/app.html.twig) */
export function embedded<T>(id: string): T | null {
  const element = document.getElementById(id);
  if (element === null || element.textContent === null || element.textContent === '') {
    return null;
  }
  try {
    return JSON.parse(element.textContent) as T;
  } catch {
    return null;
  }
}
