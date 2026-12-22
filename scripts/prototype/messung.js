// Messanzeige für den Entwurf (docs/PLAN.md Phase 1). Wird von scripts/prototype/build.py in die gebaute Kopie
// eingebunden, starter/ bleibt unverändert. Der Entwurf zeichnet in einer durchgehenden requestAnimationFrame-Schleife,
// deshalb misst ein eigener Zähler auf derselben Schleife die tatsächliche Bildrate.
(() => {
  const start = performance.now();
  const frames = []; // Zeitpunkte der letzten Bilder (ms)
  const perSecond = []; // Bilder je Sekunde seit dem Laden, je Sekunde ein Wert
  let loadedAt = null;
  let secondStart = null;
  let secondCount = 0;

  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:fixed;top:8px;right:8px;z-index:99999;font:12px/1.35 ui-monospace,Menlo,monospace;color:#fff;' +
    'background:rgba(7,14,38,.82);padding:8px 10px;border-radius:8px;white-space:pre;pointer-events:auto;' +
    'max-width:70vw;overflow:hidden';
  const text = document.createElement('div');
  const button = document.createElement('button');
  button.textContent = 'Messwerte kopieren';
  button.style.cssText = 'margin-top:6px;font:inherit;padding:4px 8px;border-radius:6px;border:0;background:#ABC950;color:#1B2A5E';
  box.append(text, button);
  text.addEventListener('click', () => {
    text.style.display = text.style.display === 'none' ? '' : 'none';
  });

  const gpu = (() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unbekannt';
    } catch {
      return 'unbekannt';
    }
  })();

  const percentile = (values, p) => {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
  };

  function stats() {
    const now = performance.now();
    const recent = frames.filter((t) => now - t <= 10_000);
    const gaps = recent.slice(1).map((t, i) => t - recent[i]);
    const avg = gaps.length ? 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
    const memory = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return {
      geraet: navigator.userAgent,
      gpu,
      bildschirm: `${screen.width}×${screen.height} CSS-px, devicePixelRatio ${devicePixelRatio}`,
      fenster: `${innerWidth}×${innerHeight}`,
      ladezeitS: loadedAt === null ? null : Math.round((loadedAt - start) / 100) / 10,
      fpsMittel10s: avg === null ? null : Math.round(avg),
      fpsMinSekunde: perSecond.length ? Math.min(...perSecond.slice(-60)) : null,
      bildzeitP95Ms: gaps.length ? Math.round(percentile(gaps, 95)) : null,
      speicherMb: memory,
    };
  }

  function render() {
    const s = stats();
    const v = (value, unit = '') => (value === null ? '–' : `${value}${unit}`);
    text.textContent =
      `Bilder/s   ${v(s.fpsMittel10s)} (min ${v(s.fpsMinSekunde)}, 60 s)\n` +
      `Bildzeit   p95 ${v(s.bildzeitP95Ms, ' ms')}\n` +
      `Geladen    ${s.ladezeitS === null ? 'lädt …' : s.ladezeitS + ' s'}\n` +
      `Speicher   ${v(s.speicherMb, ' MB')} (nur Chrome)\n` +
      `Bildschirm ${s.bildschirm}`;
  }

  button.addEventListener('click', async () => {
    const line = JSON.stringify({ zeit: new Date().toISOString(), ...stats() });
    try {
      await navigator.clipboard.writeText(line);
      button.textContent = 'Kopiert';
    } catch {
      // Ohne HTTPS (im WLAN) gibt es keine Zwischenablage: Text zum Markieren anzeigen
      window.prompt('Messwerte markieren und kopieren:', line);
    }
  });

  function tick(time) {
    frames.push(time);
    while (frames.length && time - frames[0] > 10_000) frames.shift();
    if (loadedAt !== null) {
      if (secondStart === null) secondStart = time;
      if (time - secondStart >= 1000) {
        perSecond.push(Math.round((secondCount * 1000) / (time - secondStart)));
        secondCount = 0;
        secondStart = time;
      }
      secondCount += 1;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  const waitForLoad = setInterval(() => {
    if (window.fertig) {
      loadedAt = performance.now();
      clearInterval(waitForLoad);
    }
  }, 50);

  document.addEventListener('DOMContentLoaded', () => document.body.append(box));
  if (document.body) document.body.append(box);
  setInterval(render, 500);
})();
