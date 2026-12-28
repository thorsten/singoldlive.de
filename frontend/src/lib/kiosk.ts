/**
 * Dauerbetrieb des Kioskmodus (/kiosk, docs/PLAN.md Phase 9): Bildschirm an, einmal nachts neu laden. Nichts davon
 * speichert oder sendet etwas (/datenschutz).
 */

/** In dieser Stunde lädt die Seite neu (Uhr des Geräts): Dann schaut kaum jemand zu */
const RELOAD_HOUR = 4;
/** So lange muss die Seite schon laufen, damit sie in der Stunde nicht mehrmals neu lädt */
const RELOAD_AFTER_MS = 2 * 3_600_000;
/** So oft fragt die Seite, ob es Zeit ist */
export const RELOAD_CHECK_MS = 5 * 60_000;

/** Soll die Seite jetzt neu laden? Einmal je Nacht: So kommt ein neuer Stand der Seite auch ohne Bedienung an */
export function reloadDue(loadedAt: number, now: Date): boolean {
  return now.getHours() === RELOAD_HOUR && now.getTime() - loadedAt >= RELOAD_AFTER_MS;
}

interface Sentinel {
  release: () => Promise<void>;
}

/**
 * Hält den Bildschirm an (Screen Wake Lock), solange die Seite zu sehen ist; der Browser gibt die Sperre im verdeckten
 * Tab von selbst auf, deshalb fragt die Seite bei der Rückkehr neu. Wo der Browser das nicht kann oder ablehnt
 * (Energiesparmodus), passiert nichts: Dann stellt man den Bildschirmschoner am Gerät ab. Liefert das Aufräumen.
 */
export function keepAwake(): () => void {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } }).wakeLock;
  if (wakeLock === undefined) {
    return () => undefined;
  }
  let stopped = false;
  let held: Sentinel | null = null;
  const ask = () => {
    if (document.hidden) {
      return;
    }
    wakeLock
      .request('screen')
      .then((sentinel) => {
        if (stopped) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        held = sentinel;
      })
      .catch(() => undefined);
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', ask);
    void held?.release().catch(() => undefined);
  };
}
