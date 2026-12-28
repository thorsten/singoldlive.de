const PICTURE = 'largest-contentful-paint';

/**
 * Startet React erst, wenn der Browser das erste HTML des Servers gezeichnet und als größtes Bild (LCP) gemeldet hat.
 * React ersetzt dieses HTML (createRoot). Läuft das Programm kurz nach dem ersten Bild, verwirft Chrome die schon
 * gezeichnete Quellenzeile und zählt erst die von React: Der LCP hängt dann an Download und Ausführung des Programms,
 * obwohl die Seite längst zu sehen war (docs/DECISIONS.md, „LCP der Startseite“). Ohne Inhalt vom Server, im verdeckten
 * Tab (dort wird nichts gezeichnet) und in Browsern ohne diese Meldung startet es sofort; bleibt die Meldung aus, nach
 * waitMs.
 */
export function afterFirstHtml(container: Element, start: () => void, waitMs = 500): void {
  const reports =
    typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes ?? []).includes(PICTURE);
  if (container.childElementCount === 0 || document.visibilityState === 'hidden' || !reports) {
    start();
    return;
  }

  let done = false;
  const finish = () => {
    if (done) {
      return;
    }
    done = true;
    window.clearTimeout(limit);
    observer.disconnect();
    start();
  };
  const observer = new PerformanceObserver((list) => {
    if (list.getEntries().length > 0) {
      finish();
    }
  });
  const limit = window.setTimeout(finish, waitMs);
  observer.observe({ type: PICTURE, buffered: true });
}
