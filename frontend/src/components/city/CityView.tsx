import { useEffect, useRef, useState } from 'react';
import { PLACES, startView, type View } from '../../engine/camera';
import type { ChargingInput } from '../../engine/charging';
import type { BuildingPick } from '../../engine/pick';
import type { PlantsCollection } from '../../engine/solar';
import type { TrainDeparture } from '../../engine/trains';
import type { QualityLevel } from '../../engine/quality';
import { addressesOf, loadAddresses, type Address, type AddressIndex } from '../../search/addressIndex';
import type { Engine } from '../../engine/webgl/Engine';

const PLACE_LABELS: [keyof typeof PLACES, string][] = [
  ['station', 'Bahnhof'],
  ['roofs', 'Dächer'],
  ['charging', 'Ladesäulen'],
  ['sky', 'Himmel'],
];

const QUALITY_LABELS: Record<QualityLevel, string> = { low: 'niedrig', medium: 'mittel', high: 'hoch' };

const HEIGHT = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Adressdateien nur einmal laden, erst beim ersten Klick auf ein Haus */
let addressIndex: Promise<AddressIndex> | null = null;
function addresses(): Promise<AddressIndex> {
  addressIndex ??= loadAddresses().catch((error: unknown) => {
    addressIndex = null;
    throw error;
  });
  return addressIndex;
}

/** Nur für Tests: Zwischenspeicher leeren */
export function resetAddressCache(): void {
  addressIndex = null;
}

interface Selection {
  pick: BuildingPick;
  /** null: noch nicht geladen oder nicht ladbar */
  addresses: Address[] | null;
}

/**
 * Ohne WebGL oder nach verlorenem Kontext: Standbild der Startansicht (public/city/still.webp, gebaut von
 * scripts/still.mjs im Workflow build-city.yml). Fehlt das Bild, bleibt die Seite reiner Text.
 */
function Still() {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return null;
  }
  return (
    <section aria-label="Schwabmünchen als Standbild" className="relative bg-hero">
      <img
        src="/city/still.webp"
        width={1600}
        height={680}
        loading="lazy"
        decoding="async"
        alt="Standbild von Schwabmünchen aus Süden: Häuser, Straßen, die Singold, die Bahnlinie und Felder"
        className="block h-auto w-full"
        onError={() => setMissing(true)}
      />
      <p className="absolute inset-x-3 bottom-3 text-center text-sm text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
        Standbild: Dieser Browser zeigt die Stadt nicht in 3D.
      </p>
    </section>
  );
}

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
 * und Werte nicht darauf warten. Ohne WebGL oder bei verlorenem Kontext erscheint das Standbild; der Text darüber
 * und darunter trägt alles.
 */
export function CityView({
  snowing,
  target,
  trains = null,
  charging = null,
  solarGlow = null,
}: {
  snowing: boolean;
  target: View | null;
  /** Abfahrten aus /api/live; null, solange nichts geladen ist (dann fährt kein Zug) */
  trains?: { departures: TrainDeparture[]; stale: boolean } | null;
  /** Ladesäulen aus /api/live; null, solange nichts geladen ist (dann stehen keine Säulen) */
  charging?: { sites: ChargingInput[]; stale: boolean } | null;
  /** Leuchten der Solarmodule (pvKw / installedKwp), null: neutral */
  solarGlow?: number | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'off'>(() => (hasWebGl() ? 'loading' : 'off'));
  // Stufe von Hand nur für diesen Besuch; „auto“ überlässt sie der Bildrate
  const [quality, setQuality] = useState<QualityLevel | 'auto'>('auto');
  const [level, setLevel] = useState<QualityLevel | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (state === 'off' || element === null) {
      return undefined;
    }
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    const failed = () => setState('off');
    const changed = (event: Event) => setLevel((event as CustomEvent<QualityLevel>).detail);
    const picked = (event: Event) => {
      const pick = (event as CustomEvent<BuildingPick | null>).detail;
      setSelection(pick === null ? null : { pick, addresses: null });
      if (pick !== null) {
        addresses()
          .then((index) => setSelection((current) => (current?.pick === pick ? { pick, addresses: addressesOf(index, pick) } : current)))
          .catch(() => undefined);
      }
    };
    element.addEventListener('cityfailed', failed);
    element.addEventListener('qualitychange', changed);
    element.addEventListener('buildingpick', picked);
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
      element.removeEventListener('qualitychange', changed);
      element.removeEventListener('buildingpick', picked);
      engine.current?.dispose();
      engine.current = null;
    };
    // Nur einmal starten: Der Effekt hängt nur daran, ob die Stadt überhaupt gezeichnet wird
  }, [state === 'off']);

  useEffect(() => {
    engine.current?.setLive({ snowing, cloudCover: null });
  }, [snowing, state]);

  useEffect(() => {
    engine.current?.setTrains(trains?.departures ?? [], trains?.stale ?? true);
  }, [trains, state]);

  useEffect(() => {
    engine.current?.setSolarGlow(solarGlow);
  }, [solarGlow, state]);

  // Anlagen für die Dächer erst, wenn die Stadt läuft; ändern sich höchstens täglich
  useEffect(() => {
    if (state !== 'ready') {
      return undefined;
    }
    const controller = new AbortController();
    fetch('/api/plants', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? (response.json() as Promise<{ plants: PlantsCollection | null }>) : null))
      .then((body) => engine.current?.setPlants(body?.plants ?? null))
      .catch(() => undefined);
    return () => controller.abort();
  }, [state]);

  useEffect(() => {
    engine.current?.setCharging(charging?.sites ?? [], charging?.stale ?? true);
  }, [charging, state]);

  useEffect(() => {
    if (target !== null) {
      engine.current?.flyTo(target);
    }
  }, [target]);

  useEffect(() => {
    engine.current?.setQuality(quality === 'auto' ? null : quality);
  }, [quality, state]);

  if (state === 'off') {
    return <Still />;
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
      {selection === null ? null : (
        <div aria-live="polite" className="absolute left-3 top-16 max-w-[calc(100%-1.5rem)] rounded-2xl bg-hero/85 py-2 pl-4 pr-12 text-sm text-white backdrop-blur">
          <p className="font-bold">
            {selection.addresses === null
              ? 'Haus'
              : selection.addresses.length === 0
                ? 'Ohne Adresse'
                : selection.addresses.map((a) => `${a.street} ${a.number}`).join(', ')}
          </p>
          <p>
            {selection.pick.estimated
              ? `etwa ${HEIGHT.format(selection.pick.height)} m hoch (geschätzt)`
              : `${HEIGHT.format(selection.pick.height)} m hoch`}
          </p>
          <button type="button" aria-label="Auswahl schließen" className="absolute right-0.5 top-0.5 h-11 w-11 rounded-full hover:bg-hero" onClick={() => setSelection(null)}>
            ×
          </button>
        </div>
      )}
      <label className="absolute right-3 top-3 flex items-center gap-2 rounded-full bg-hero/85 px-3 text-sm text-white backdrop-blur">
        Bildqualität
        <select
          value={quality}
          onChange={(event) => setQuality(event.target.value as QualityLevel | 'auto')}
          className="min-h-11 bg-transparent text-white"
        >
          <option value="auto" className="text-hero">
            {level === null ? 'automatisch' : `automatisch (${QUALITY_LABELS[level]})`}
          </option>
          {(Object.keys(QUALITY_LABELS) as QualityLevel[]).map((key) => (
            <option key={key} value={key} className="text-hero">
              {QUALITY_LABELS[key]}
            </option>
          ))}
        </select>
      </label>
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
