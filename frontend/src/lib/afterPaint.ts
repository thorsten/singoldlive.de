/**
 * Führt etwas aus, nachdem der Browser das nächste Bild gemalt hat. Für Arbeit, die nicht zum ersten Bild gehört
 * (Standbild und Stadtdaten laden): Startete sie im selben Atemzug wie der erste Render von React, stritte sie mit
 * Schriften und Programm um die Leitung, und Lighthouse rechnete sie der Überschrift (LCP) zu (docs/DECISIONS.md).
 * Im verdeckten Tab meldet der Browser kein Bild; dann läuft es nach fallbackMs trotzdem. Liefert den Abbruch.
 */
export function afterPaint(callback: () => void, fallbackMs = 200): () => void {
  let done = false;
  let inner = 0;
  const run = () => {
    if (!done) {
      done = true;
      callback();
    }
  };
  const fallback = window.setTimeout(run, fallbackMs);
  // requestAnimationFrame läuft vor dem Malen, der Zeitgeber darin danach
  const frame = window.requestAnimationFrame(() => {
    inner = window.setTimeout(run, 0);
  });
  return () => {
    done = true;
    window.clearTimeout(fallback);
    window.clearTimeout(inner);
    window.cancelAnimationFrame(frame);
  };
}
