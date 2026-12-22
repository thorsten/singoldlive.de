/** Läuft die Seite als installierte App (eigenes Fenster, kein Browser-Tab)? iOS meldet es über navigator.standalone */
export function isInstalled(win: Window = window): boolean {
  const media = typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches;
  return media || (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * Registriert public/sw.js (installierbare PWA, die Stadt auch offline). Nur im Build: im Vite-Dev-Server würde der
 * Service Worker veraltete Module aus dem Cache liefern.
 *
 * Der erste Besuch lädt seine Programmdateien, bevor der Service Worker läuft; die Seite nennt sie ihm danach
 * („cache-assets“), sonst wäre sie erst nach dem zweiten Besuch ohne Netz zu öffnen. Was in diesem Augenblick noch
 * lädt (die nachgeladene Engine), begann ohne Service Worker und steht noch nicht in der Liste: Solche Dateien meldet
 * die Seite nach, sobald sie fertig sind.
 * Im Browser-Tab landet im Cache, was der Besuch ohnehin lädt. Die installierte App holt zusätzlich die ganze Stadt
 * (Nachricht „cache-city“, rund 1 MB): Wer installiert, will sie auch ohne Netz, und der erste Aufruf im Browser
 * bleibt im Leistungsbudget (docs/PLAN.md Abschnitt 7).
 */
export function registerServiceWorker(enabled: boolean, nav: Navigator = navigator, installed: boolean = isInstalled()): void {
  if (!enabled || !('serviceWorker' in nav)) {
    return;
  }
  window.addEventListener('load', () => {
    nav.serviceWorker
      .register('/sw.js')
      .then(() => nav.serviceWorker.ready)
      .then((registration) => {
        const send = (urls: string[]) => registration.active?.postMessage({ type: 'cache-assets', urls });
        send(performance.getEntriesByType('resource').map((entry) => entry.name));
        if (typeof PerformanceObserver === 'function') {
          new PerformanceObserver((list) => {
            const later = list
              .getEntries()
              .map((entry) => entry.name)
              .filter((name) => name.includes('/build/'));
            if (later.length > 0) {
              send(later);
            }
          }).observe({ type: 'resource' });
        }
        if (installed) {
          registration.active?.postMessage({ type: 'cache-city' });
        }
      })
      .catch(() => {
        // Ohne Service Worker läuft die Seite normal weiter, nur nicht offline
      });
  });
}
