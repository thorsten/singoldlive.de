import { useEffect, useRef, useState } from 'react';
import { PLACES, startView, type View } from '../../engine/camera';
import type { Engine } from '../../engine/webgl/Engine';

const PLACE_LABELS: [keyof typeof PLACES, string][] = [
  ['station', 'Bahnhof'],
  ['roofs', 'Dächer'],
  ['charging', 'Ladesäulen'],
  ['sky', 'Himmel'],
];

/** WebGL vorhanden? jsdom und alte Browser haben es nicht; dann bleibt die Seite reiner Text */
export function hasWebGl(): boolean {
  if (typeof window.WebGLRenderingContext === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) !== null;
  } catch {
    return false;
  }
}

/**
 * Die Stadt in 3D (docs/PLAN.md Phase 3). three.js lädt erst nach dem ersten Bild als eigenes Paket, damit Überschrift
 * und Werte nicht darauf warten. Ohne WebGL oder bei verlorenem Kontext verschwindet der Abschnitt; der Text darüber
 * und darunter trägt alles.
 */
export function CityView({ snowing, target }: { snowing: boolean; target: View | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'off'>(() => (hasWebGl() ? 'loading' : 'off'));

  useEffect(() => {
    const element = canvas.current;
    if (state === 'off' || element === null) {
      return undefined;
    }
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    const failed = () => setState('off');
    element.addEventListener('cityfailed', failed);
    void import('../../engine/webgl/Engine')
      .then(async ({ Engine: EngineClass }) => {
        if (cancelled) {
          return;
        }
        const created = new EngineClass(element, { reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
        engine.current = created;
        observer = new ResizeObserver(() => created.resize());
        observer.observe(element);
        await created.start();
        if (!cancelled) {
          setState('ready');
        }
      })
      .catch(() => setState('off'));
    return () => {
      cancelled = true;
      observer?.disconnect();
      element.removeEventListener('cityfailed', failed);
      engine.current?.dispose();
      engine.current = null;
    };
    // Nur einmal starten: Der Effekt hängt nur daran, ob die Stadt überhaupt gezeichnet wird
  }, [state === 'off']);

  useEffect(() => {
    engine.current?.setLive({ snowing, cloudCover: null });
  }, [snowing, state]);

  useEffect(() => {
    if (target !== null) {
      engine.current?.flyTo(target);
    }
  }, [target]);

  if (state === 'off') {
    return null;
  }

  return (
    <section aria-label="Schwabmünchen in 3D" className="relative bg-hero">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="3D-Ansicht von Schwabmünchen. Ziehen, zoomen und drehen mit Maus, Finger oder Pfeiltasten."
        className="block h-[68svh] min-h-[420px] w-full touch-none outline-offset-[-4px]"
      />
      {state === 'loading' ? (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-hero-muted">Die Stadt wird geladen …</p>
      ) : null}
      <nav aria-label="Orte in der Stadt" className="absolute inset-x-0 bottom-3 flex flex-wrap justify-center gap-2 px-3">
        {PLACE_LABELS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="min-h-11 rounded-full bg-hero/85 px-4 text-sm text-white backdrop-blur hover:bg-hero"
            onClick={() => engine.current?.flyTo(PLACES[key])}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="min-h-11 rounded-full bg-hero/85 px-4 text-sm text-white backdrop-blur hover:bg-hero"
          onClick={() => {
            const element = canvas.current;
            engine.current?.flyTo(startView((element?.clientWidth ?? 1) / (element?.clientHeight ?? 1)));
          }}
        >
          Ganze Stadt
        </button>
      </nav>
    </section>
  );
}
