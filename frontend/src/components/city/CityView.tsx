import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KEY_HELP, type Insets, type Target } from '../../engine/camera';
import { loadAddresses } from '../../search/addressIndex';
import type { ChargingInput } from '../../engine/charging';
import type { BuildingPick } from '../../engine/pick';
import type { HomeRoof, PlantsCollection } from '../../engine/solar';
import type { TrainDeparture } from '../../engine/trains';
import { loadQuality, saveQuality, type QualityLevel } from '../../engine/quality';
import { decodeRadar, type RadarResponse } from '../../engine/radar';
import { skyState, type SkyInput } from '../../engine/sky';
import { HOME_EVENT, loadHome, loadHomeSettings } from '../../search/house';
import type { Engine } from '../../engine/webgl/Engine';
import type { EngineRoute } from '../../engine/webgl/RouteLayer';
import type { PoiSignInput } from '../../engine/poiSigns';

const QUALITY_LABELS: Record<QualityLevel, string> = { low: 'niedrig', medium: 'mittel', high: 'hoch' };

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
    <figure aria-label="Schwabmünchen als Standbild" className="absolute inset-0 m-0">
      <img
        src="/city/still.webp"
        width={1600}
        height={680}
        loading="lazy"
        decoding="async"
        alt="Standbild von Schwabmünchen aus Süden: Häuser, Straßen, die Singold, die Bahnlinie und Felder"
        className="h-full w-full object-cover"
        onError={() => setMissing(true)}
      />
      <figcaption className="absolute right-2.5 top-[170px] rounded-xl bg-panel/90 px-3 py-1 text-sm text-panel-soft sm:right-4 sm:top-4">
        Standbild: Dieser Browser zeigt die Stadt nicht in 3D.
      </figcaption>
    </figure>
  );
}

/**
 * Blickpunkt der Stadt in Metern, wie die Engine ihn zuletzt gezeichnet hat (data-target am Canvas); null ohne Stadt.
 * Für die Entfernungen in der Liste „Orte“, wenn kein Haus gemerkt ist.
 */
export function viewCentre(root: ParentNode = document): { x: number; z: number } | null {
  const [x, z] = (root.querySelector('canvas[data-target]')?.getAttribute('data-target') ?? '').split(' ').map(Number);
  return x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z) ? null : { x, z };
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
  weather = null,
  radar = null,
  target,
  trains = null,
  charging = null,
  solarGlow = null,
  onPick,
  onChargingPick,
  onStopPick,
  onHomeRoof,
  onHomePick,
  insets = null,
  onOff,
  controls = null,
  route = null,
  pois = null,
  onPoiPick,
  onPoiCluster,
}: {
  /** Schilder des Filters „Orte“; null: kein Filter, dann steht kein einziges neues Schild in der Stadt */
  pois?: readonly PoiSignInput[] | null;
  /** Tipp auf das Schild eines Orts: OSM-Nummer aus pois-osm.json */
  onPoiPick?: (id: string) => void;
  /** Tipp auf eine Gruppe von Orten, die auch aus der Nähe zusammen stehen: ihre Nummern */
  onPoiCluster?: (ids: string[]) => void;
  /** Route der Routenplanung als Band in der Stadt; null: keine */
  route?: EngineRoute | null;
  /** Wetter aus /api/live; null, solange nichts geladen ist. Dann und bei veralteten Daten bleibt der Himmel klar */
  weather?: SkyInput | null;
  /** Radarbilder aus /api/radar; null: keine geladen oder nicht aktuell, dann fällt Niederschlag über der ganzen Stadt */
  radar?: RadarResponse | null;
  target: Target | null;
  /** Was Kopf, Karte und Werte verdecken; Haus und Route rücken in die Mitte des freien Teils */
  insets?: Insets | null;
  /** Klick auf das Schild „Mein Haus“ */
  onHomePick?: () => void;
  /** Abfahrten aus /api/live; null, solange nichts geladen ist (dann fährt kein Zug) */
  trains?: { departures: TrainDeparture[]; stale: boolean } | null;
  /** Ladesäulen aus /api/live; null, solange nichts geladen ist (dann stehen keine Säulen) */
  charging?: { sites: ChargingInput[]; stale: boolean } | null;
  /** Leuchten der Solarmodule (pvKw / installedKwp), null: neutral */
  solarGlow?: number | null;
  /** Klick auf ein Haus (null: daneben); die Seite zeigt Adresse und Höhe in der Tafel oben links */
  onPick?: (pick: BuildingPick | null) => void;
  /** Klick auf eine Ladesäule, ihr Schild oder ihr Zeichen: id des Standorts aus /api/live */
  onChargingPick?: (id: string) => void;
  /** Klick auf eine Bushaltestelle, ihren Mast, ihr Schild oder ihr Zeichen: Haltestellennummer aus stops-osm.json */
  onStopPick?: (id: string) => void;
  /** Was sich am Dach von „Mein Haus“ einstellen lässt; null, solange das Haus nicht geladen ist */
  onHomeRoof?: (roof: HomeRoof | null) => void;
  /** Die Stadt wird nicht (mehr) in 3D gezeichnet: kein WebGL, Start gescheitert oder Kontext verloren */
  onOff?: () => void;
  /** Knöpfe oben rechts vor der Bildqualität (Nur Stadt, Vollbild) */
  controls?: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'off'>(() => (hasWebGl() ? 'loading' : 'off'));
  // Stufe von Hand nur für diesen Besuch; „auto“ überlässt sie der Bildrate
  const [quality, setQuality] = useState<QualityLevel | 'auto'>(loadQuality);
  const [level, setLevel] = useState<QualityLevel | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onChargingPickRef = useRef(onChargingPick);
  onChargingPickRef.current = onChargingPick;
  const onStopPickRef = useRef(onStopPick);
  onStopPickRef.current = onStopPick;
  const onHomeRoofRef = useRef(onHomeRoof);
  onHomeRoofRef.current = onHomeRoof;
  const onHomePickRef = useRef(onHomePick);
  onHomePickRef.current = onHomePick;
  const onOffRef = useRef(onOff);
  onOffRef.current = onOff;
  const onPoiPickRef = useRef(onPoiPick);
  onPoiPickRef.current = onPoiPick;
  const onPoiClusterRef = useRef(onPoiCluster);
  onPoiClusterRef.current = onPoiCluster;

  useEffect(() => {
    if (state === 'off') {
      onOffRef.current?.();
    }
  }, [state]);

  useEffect(() => {
    const element = canvas.current;
    if (state === 'off' || element === null) {
      return undefined;
    }
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    const failed = () => setState('off');
    const changed = (event: Event) => setLevel((event as CustomEvent<QualityLevel>).detail);
    const picked = (event: Event) => onPickRef.current?.((event as CustomEvent<BuildingPick | null>).detail);
    element.addEventListener('cityfailed', failed);
    element.addEventListener('qualitychange', changed);
    const homeRoof = (event: Event) => onHomeRoofRef.current?.((event as CustomEvent<HomeRoof | null>).detail);
    element.addEventListener('buildingpick', picked);
    const chargingPicked = (event: Event) => onChargingPickRef.current?.((event as CustomEvent<string>).detail);
    element.addEventListener('chargingpick', chargingPicked);
    const stopPicked = (event: Event) => onStopPickRef.current?.((event as CustomEvent<string>).detail);
    element.addEventListener('stoppick', stopPicked);
    element.addEventListener('homeroof', homeRoof);
    const homePicked = () => onHomePickRef.current?.();
    element.addEventListener('homepick', homePicked);
    const poiPicked = (event: Event) => onPoiPickRef.current?.((event as CustomEvent<string>).detail);
    element.addEventListener('poipick', poiPicked);
    const poiCluster = (event: Event) => onPoiClusterRef.current?.((event as CustomEvent<string[]>).detail);
    element.addEventListener('poicluster', poiCluster);
    void import('../../engine/webgl/Engine')
      .then(async ({ Engine: EngineClass }) => {
        if (cancelled) {
          return;
        }
        const created = new EngineClass(element, {
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          // Interner Schalter: ein Build mit VITE_TERRAIN=0 zeichnet die Stadt flach (docs/DECISIONS.md)
          terrain: import.meta.env['VITE_TERRAIN'] !== '0',
          // Nur zum Messen (scripts/start-measure.mjs): Kacheln, die gleichzeitig unterwegs sind, und Zahl der Worker
          ...(import.meta.env['VITE_TILES_PARALLEL'] === undefined ? {} : { parallel: Number(import.meta.env['VITE_TILES_PARALLEL']) }),
          ...(import.meta.env['VITE_TILE_WORKERS'] === undefined ? {} : { workers: Number(import.meta.env['VITE_TILE_WORKERS']) }),
        });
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
      element.removeEventListener('chargingpick', chargingPicked);
      element.removeEventListener('stoppick', stopPicked);
      element.removeEventListener('homeroof', homeRoof);
      element.removeEventListener('homepick', homePicked);
      element.removeEventListener('poipick', poiPicked);
      element.removeEventListener('poicluster', poiCluster);
      engine.current?.dispose();
      engine.current = null;
    };
    // Nur einmal starten: Der Effekt hängt nur daran, ob die Stadt überhaupt gezeichnet wird
  }, [state === 'off']);

  useEffect(() => {
    engine.current?.setLive(skyState(weather));
  }, [weather, state]);

  useEffect(() => {
    engine.current?.setRadar(decodeRadar(radar));
  }, [radar, state]);

  useEffect(() => {
    engine.current?.setTrains(trains?.departures ?? [], trains?.stale ?? true);
  }, [trains, state]);

  useEffect(() => {
    engine.current?.setSolarGlow(solarGlow);
  }, [solarGlow, state]);

  // Anlagen für die Dächer erst, wenn die Stadt läuft; ändern sich höchstens täglich. Braucht eine große Anlage
  // Nachbardächer, kommen die Adressen dazu: Module gehen nur auf Dächer ohne fremde Adresse.
  useEffect(() => {
    if (state !== 'ready') {
      return undefined;
    }
    const controller = new AbortController();
    fetch('/api/plants', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? (response.json() as Promise<{ plants: PlantsCollection | null }>) : null))
      .then((body) => {
        engine.current?.setPlants(body?.plants ?? null);
        return engine.current?.needsAddresses() === true ? loadAddresses() : null;
      })
      .then((index) => {
        if (index !== null && !controller.signal.aborted) {
          engine.current?.setAddresses(
            index.addresses.flatMap((address) => address.buildings.map((b) => [b.set, b.i, b.j, b.index, `${address.street} ${address.number}`] as const)),
          );
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [state]);

  useEffect(() => {
    engine.current?.setCharging(charging?.sites ?? [], charging?.stale ?? true);
  }, [charging, state]);

  useEffect(() => {
    engine.current?.setRoute(route);
  }, [route, state]);

  // Ohne Filter (null) ruft die Seite die Engine erst gar nicht: beim Start ändert sich nichts
  const poisShown = useRef(false);
  useEffect(() => {
    if (pois === null && !poisShown.current) {
      return;
    }
    poisShown.current = pois !== null;
    engine.current?.setPois(pois);
  }, [pois, state]);

  useEffect(() => {
    if (insets !== null) {
      engine.current?.setInsets(insets);
    }
  }, [insets, state]);

  useEffect(() => {
    if (target !== null) {
      engine.current?.flyTo(target);
    }
  }, [target]);

  useEffect(() => {
    engine.current?.setQuality(quality === 'auto' ? null : quality);
  }, [quality, state]);

  // Schild, eigene Module und gedrehtes Dach von „Mein Haus“: nur im localStorage, Änderungen meldet saveHome()
  useEffect(() => {
    if (state !== 'ready') {
      return undefined;
    }
    const update = () => {
      const home = loadHome();
      engine.current?.setHome(home === null ? null : { x: home.x, z: home.z, buildings: home.buildings, ...loadHomeSettings() });
    };
    update();
    window.addEventListener(HOME_EVENT, update);
    return () => window.removeEventListener(HOME_EVENT, update);
  }, [state]);

  const centre = insets === null ? undefined : { left: `calc(50% + ${(insets.left - insets.right) / 2}px)`, top: `calc(50% + ${(insets.top - insets.bottom) / 2}px)` };

  const toolbar = (
    <div className="absolute bottom-[124px] right-2.5 z-10 max-sm:group-data-[carded=true]:hidden flex flex-col items-end gap-2 sm:bottom-auto sm:right-4 sm:top-4">
      <div className="flex gap-2">{controls}</div>
      {state === 'off' ? null : (
        <label className="hidden items-center gap-2 rounded-full bg-panel px-4 text-sm text-panel-soft group-data-[pure=true]:hidden sm:flex">
          Bildqualität
          <select
            value={quality}
            onChange={(event) => {
              const chosen = event.target.value as QualityLevel | 'auto';
              saveQuality(chosen);
              setQuality(chosen);
            }}
            className="min-h-11 bg-transparent font-bold text-panel-ink"
          >
            <option value="auto" className="text-panel">
              {level === null ? 'automatisch' : `automatisch (${QUALITY_LABELS[level]})`}
            </option>
            {(Object.keys(QUALITY_LABELS) as QualityLevel[]).map((key) => (
              <option key={key} value={key} className="text-panel">
                {QUALITY_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  if (state === 'off') {
    return (
      <>
        <Still />
        {toolbar}
      </>
    );
  }

  return (
    <>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="3D-Ansicht von Schwabmünchen. Ziehen, zoomen und drehen mit Maus, Finger oder Tastatur."
        aria-describedby="stadt-tasten"
        className="peer absolute inset-0 block h-full w-full touch-none outline-offset-[-4px]"
      />
      {/* Nur bei Bedienung mit der Tastatur: Marke in der Mitte des freien Teils (dort wählt die Eingabetaste) und die Belegung */}
      <span aria-hidden="true" style={centre} className="pointer-events-none absolute left-1/2 top-1/2 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-lime shadow peer-focus-visible:block" />
      <p
        id="stadt-tasten"
        style={centre === undefined ? undefined : { left: centre.left, top: `calc(${centre.top} + 2.25rem)` }}
        className="pointer-events-none absolute left-1/2 top-[calc(50%+2.25rem)] z-10 hidden w-max max-w-[min(92vw,30rem)] -translate-x-1/2 rounded-xl bg-panel/95 px-3 py-1.5 text-center text-sm text-panel-ink peer-focus-visible:block"
      >
        {KEY_HELP}
      </p>
      {state === 'loading' ? (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-panel-soft">Die Stadt wird geladen …</p>
      ) : null}
      {toolbar}
    </>
  );
}
