import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { KEY_HELP, type Insets, type Target } from '../../engine/camera';
import { loadAddresses } from '../../search/addressIndex';
import type { ChargingInput } from '../../engine/charging';
import type { BuildingPick } from '../../engine/pick';
import type { HomeRoof } from '../../engine/solar';
import type { TrainDeparture } from '../../engine/trains';
import { loadQuality, saveQuality, type QualityLevel } from '../../engine/quality';
import { decodeRadar, type RadarResponse } from '../../engine/radar';
import { skyState, type SkyInput, type SkyState } from '../../engine/sky';
import { coverDone, COVER_FADE_MS, COVER_MAX_MS, stillFit, stillTone } from '../../engine/startStill';
import { sunPosition } from '../../engine/sun';
import { ORIGIN } from '../../engine/geo';
import { HOME_EVENT, loadHome, loadHomeSettings } from '../../search/house';
import type { Engine } from '../../engine/webgl/Engine';
import type { CityStart } from '../../engine/cityStart';
import { afterPaint } from '../../lib/afterPaint';
import type { EngineRoute } from '../../engine/webgl/RouteLayer';
import type { GroupLabel, PoiSignInput } from '../../engine/poiSigns';
import type { Panel } from '../../engine/signLayout';
import type { Spot } from '../../engine/shade/day';
import { loadPlants } from '../../api/plants';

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
 * Standbild über der Stadt, solange ihre Kacheln laden (engine/startStill.ts): der Startblick für Desktop oder Telefon,
 * genau über dem Bild der Engine, bei Nacht und Schnee getönt. Reine Zierde: Das Canvas der Stadt darunter trägt die
 * Beschriftung, Maus und Finger gehen hindurch. Gezeichnet wird in ein eigenes 2D-Canvas statt als <img>: Ein Bild über
 * die ganze Bühne wäre sonst das größte Element der Seite und damit das LCP, das die Überschrift im HTML tragen soll
 * (docs/PLAN.md Abschnitt 7; gemessen 2,65 s statt 2,17 s). Das Canvas liegt in einem geschlossenen Shadow-DOM, damit
 * „canvas“ auf der Seite eindeutig die Stadt bleibt (Tests, viewCentre). Fehlt das Bild, bleibt die Stadt sichtbar, wie
 * sie lädt.
 */
const stillRoots = new WeakMap<HTMLElement, ShadowRoot>();

function StartStill({ fading, sky, onGone }: { fading: boolean; sky: SkyState; onGone: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useLayoutEffect(() => {
    const element = frame.current;
    if (element !== null && element.clientWidth > 0 && element.clientHeight > 0) {
      setStage({ width: element.clientWidth, height: element.clientHeight });
    }
  }, []);
  // Ende des Überblendens; der Zeitgeber fängt Browser, die transitionend nicht melden (verdeckter Tab)
  useEffect(() => {
    if (!fading) {
      return undefined;
    }
    const timer = window.setTimeout(onGone, COVER_FADE_MS + 200);
    return () => window.clearTimeout(timer);
  }, [fading, onGone]);
  const fit = stillFit(stage.width, stage.height);
  const [sun] = useState(() => sunPosition(new Date(), ORIGIN.lat, ORIGIN.lon).elevation);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';
    // Nach Schriften und Programm: Das Bild soll die Überschrift nicht aufhalten
    image.fetchPriority = 'low';
    image.onload = () => {
      const host = picture.current;
      if (cancelled || host === null) {
        return;
      }
      // Ein Element bekommt nur einmal ein Shadow-DOM (StrictMode ruft den Effekt in der Entwicklung zweimal)
      const root = stillRoots.get(host) ?? host.attachShadow({ mode: 'closed' });
      stillRoots.set(host, root);
      const target = document.createElement('canvas');
      target.width = image.naturalWidth;
      target.height = image.naturalHeight;
      target.style.cssText = 'display:block;width:100%;height:100%';
      target.getContext('2d')?.drawImage(image, 0, 0);
      root.replaceChildren(target);
      setDrawn(true);
    };
    image.onerror = () => {
      if (!cancelled) {
        onGone();
      }
    };
    // Erst nach dem ersten Bild der Seite anfragen (afterPaint)
    const cancelStart = afterPaint(() => {
      image.src = fit.src;
    });
    return () => {
      cancelled = true;
      cancelStart();
    };
  }, [fit.src, onGone]);
  return (
    <div
      ref={frame}
      data-start-still={fading ? 'fading' : drawn ? 'shown' : 'loading'}
      aria-hidden="true"
      onTransitionEnd={onGone}
      style={{ transitionDuration: `${COVER_FADE_MS}ms` }}
      className={`pointer-events-none absolute inset-0 z-[1] overflow-hidden transition-opacity ease-out ${fading ? 'opacity-0' : 'opacity-100'}`}
    >
      <div
        ref={picture}
        style={{ width: fit.width, height: fit.height, filter: stillTone(sun, sky) }}
        className={`absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 ${drawn ? '' : 'invisible'}`}
      />
    </div>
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
  poiGroup,
  onPoiPick,
  onPoiCluster,
  blocked = null,
  selected = null,
  overview = null,
  roofPick = null,
  onRoofPick,
  sun = null,
  onSpotPick,
  tour = false,
}: {
  /**
   * Kioskmodus (pages/KioskPage.tsx): Die Kamera fliegt den Rundflug aus engine/tour.ts, sobald das Standbild geht.
   * Keine Knöpfe, keine Tastatur, kein Schild von „Mein Haus“; die Seite hält Maus und Finger fern (inert)
   */
  tour?: boolean;
  /**
   * „Wann habe ich Sonne?“ ist offen: Ein Tipp wählt eine Stelle statt eines Hauses (onSpotPick), spot trägt das
   * Zeichen, light zeigt Licht und Schatten eines anderen Zeitpunkts (null: jetzt), centre zählt hoch, wenn die
   * Stelle in der Bildmitte gewählt werden soll. null: alles wie immer
   */
  sun?: { spot: Spot | null; light: Date | null; centre: number } | null;
  onSpotPick?: (spot: Spot) => void;
  /** Aufschrift der Gruppen; ohne: die Worte des Filters „Orte“ („5 offen“) */
  poiGroup?: GroupLabel | undefined;
  /** Rechtecke der Tafeln und Knöpfe über der Stadt in Pixeln der Bühne: Darunter steht kein Schild */
  blocked?: readonly Panel[] | null;
  /** Schlüssel des Schilds, dessen Karte offen ist (charging:…, stop:…, poi:…) */
  selected?: string | null;
  /** Überblick über Ladesäulen oder Dächer: Die Kamera zeigt alle Orte im freien Teil; null: keiner */
  overview?: { points: readonly { x: number; z: number }[]; hide: 'charging' | null; sign?: number } | null;
  /** Dach einer Anlage aus dem Überblick (Nummer aus /api/plants): Die Stadt meldet das Gebäude über onRoofPick */
  roofPick?: { id: string } | null;
  onRoofPick?: (pick: BuildingPick) => void;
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
  // Standbild über der ladenden Stadt: bleibt, bis die Kacheln im Bild da sind (höchstens vier Sekunden), dann blendet es aus
  const [cover, setCover] = useState<'shown' | 'fading' | 'gone'>('shown');
  const coverGone = useCallback(() => setCover('gone'), []);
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
  const onRoofPickRef = useRef(onRoofPick);
  onRoofPickRef.current = onRoofPick;
  const onSpotPickRef = useRef(onSpotPick);
  onSpotPickRef.current = onSpotPick;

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
    const roofPicked = (event: Event) => onRoofPickRef.current?.((event as CustomEvent<BuildingPick>).detail);
    element.addEventListener('roofpick', roofPicked);
    const spotPicked = (event: Event) => {
      const spot = (event as CustomEvent<Spot | null>).detail;
      if (spot !== null) {
        onSpotPickRef.current?.(spot);
      }
    };
    element.addEventListener('spotpick', spotPicked);
    // Wann das Standbild geht, entscheidet coverDone(); mit prefers-reduced-motion ohne Überblenden
    const still = { ready: false, moved: false };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const uncover = () => {
      if (!cancelled && coverDone(performance.now(), still)) {
        setCover((current) => (current === 'shown' ? (reduced ? 'gone' : 'fading') : current));
      }
    };
    const visibleReady = () => {
      still.ready = true;
      // Zwei Bilder warten: Das Bild mit allen Kacheln ist dann auch auf dem Schirm
      requestAnimationFrame(() => requestAnimationFrame(uncover));
    };
    const viewMoved = () => {
      still.moved = true;
      uncover();
    };
    element.addEventListener('visibleready', visibleReady);
    element.addEventListener('viewmoved', viewMoved);
    const coverTimer = window.setTimeout(uncover, Math.max(0, COVER_MAX_MS - performance.now()));
    // Interner Schalter: ein Build mit VITE_TERRAIN=0 zeichnet die Stadt flach (docs/DECISIONS.md)
    const terrain = import.meta.env['VITE_TERRAIN'] !== '0';
    // Nur zum Messen (scripts/start-measure.mjs): Kacheln, die gleichzeitig unterwegs sind, und Zahl der Worker
    const measured = {
      ...(import.meta.env['VITE_TILES_PARALLEL'] === undefined ? {} : { parallel: Number(import.meta.env['VITE_TILES_PARALLEL']) }),
      ...(import.meta.env['VITE_TILE_WORKERS'] === undefined ? {} : { workers: Number(import.meta.env['VITE_TILE_WORKERS']) }),
    };
    // Manifest, Gelände und die Kacheln des Startblicks laufen schon los, während three.js noch lädt (cityStart.ts,
    // ein eigenes kleines Paket: Das erste Skript der Seite wächst nicht, die Überschrift wartet nicht darauf).
    // Geht das nicht (kein Worker), versucht es die Engine selbst und meldet den Fehler wie bisher.
    // Erst nach dem ersten Bild der Seite (afterPaint), damit die Überschrift nicht darauf wartet.
    let city: CityStart | undefined;
    let cancelEarly = (): void => undefined;
    const early = new Promise<void>((resolve) => {
      cancelEarly = afterPaint(() => {
        import('../../engine/cityStart')
          .then(({ startCity }) => {
            if (!cancelled) {
              city = startCity({ screen: { width: element.clientWidth || window.innerWidth, height: element.clientHeight || window.innerHeight }, terrain, ...measured });
            }
          })
          .catch(() => undefined)
          .finally(resolve);
      });
    });
    void import('../../engine/webgl/Engine')
      .then(async ({ Engine: EngineClass }) => {
        await early;
        if (cancelled) {
          return;
        }
        const created = new EngineClass(element, {
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          terrain,
          ...measured,
          ...(city === undefined ? {} : { city }),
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
      element.removeEventListener('roofpick', roofPicked);
      element.removeEventListener('spotpick', spotPicked);
      element.removeEventListener('visibleready', visibleReady);
      element.removeEventListener('viewmoved', viewMoved);
      window.clearTimeout(coverTimer);
      cancelEarly();
      if (engine.current === null) {
        // Die Engine hat nie übernommen: Worker des frühen Starts selbst beenden
        city?.loader.dispose();
      }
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
    loadPlants()
      .then((plants) => {
        if (controller.signal.aborted) {
          return null;
        }
        engine.current?.setPlants(plants);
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
    engine.current?.setPois(pois, ...(poiGroup === undefined ? [] : [poiGroup]));
  }, [pois, poiGroup, state]);

  useEffect(() => {
    if (blocked !== null) {
      engine.current?.setBlocked(blocked);
    }
  }, [blocked, state]);

  useEffect(() => {
    engine.current?.setSelected(selected);
  }, [selected, state]);

  // Ohne Überblick (null) ruft die Seite die Engine erst gar nicht: beim Start ändert sich nichts
  const overviewShown = useRef(false);
  useEffect(() => {
    if (overview === null && !overviewShown.current) {
      return;
    }
    overviewShown.current = overview !== null;
    engine.current?.setOverview(overview?.points ?? null, overview?.hide ?? null, overview?.sign);
  }, [overview, state]);

  useEffect(() => {
    if (roofPick !== null) {
      engine.current?.pickPlant(roofPick.id);
    }
  }, [roofPick]);

  // Ohne „Wann habe ich Sonne?“ (null) ruft die Seite die Engine erst gar nicht: beim Start ändert sich nichts
  const sunShown = useRef(false);
  const sunOpen = sun !== null;
  const sunSpot = sun?.spot ?? null;
  const sunLight = sun?.light?.getTime() ?? null;
  useEffect(() => {
    if (!sunOpen && !sunShown.current) {
      return;
    }
    sunShown.current = sunOpen;
    engine.current?.setSpotMode(sunOpen);
    engine.current?.setSpot(sunSpot);
    engine.current?.setLightPreview(sunLight === null ? null : new Date(sunLight));
  }, [sunOpen, sunSpot, sunLight, state]);

  const sunCentre = sun?.centre ?? 0;
  useEffect(() => {
    if (sunCentre > 0) {
      engine.current?.pickSpotAtCentre();
    }
  }, [sunCentre]);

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

  // Der Rundflug beginnt erst, wenn das Standbild geht: Bis dahin zeigt es den Startblick, von dem er losfliegt
  const touring = tour && state === 'ready' && cover !== 'shown';
  useEffect(() => {
    if (touring) {
      engine.current?.setTour(true);
    }
  }, [touring]);

  // Schild, eigene Module und gedrehtes Dach von „Mein Haus“: nur im localStorage, Änderungen meldet saveHome()
  useEffect(() => {
    if (state !== 'ready' || tour) {
      return undefined;
    }
    const update = () => {
      const home = loadHome();
      engine.current?.setHome(home === null ? null : { x: home.x, z: home.z, buildings: home.buildings, ...loadHomeSettings() });
    };
    update();
    window.addEventListener(HOME_EVENT, update);
    return () => window.removeEventListener(HOME_EVENT, update);
  }, [state, tour]);

  const centre = insets === null ? undefined : { left: `calc(50% + ${(insets.left - insets.right) / 2}px)`, top: `calc(50% + ${(insets.top - insets.bottom) / 2}px)` };

  const toolbar = tour ? null : (
    <div className="absolute bottom-[124px] right-2.5 z-10 max-sm:group-data-[carded=true]:hidden flex flex-col items-end gap-2 sm:bottom-auto sm:right-4 sm:top-4">
      <div data-block="" className="flex gap-2">{controls}</div>
      {state === 'off' ? null : (
        <label data-block="" className="hidden items-center gap-2 rounded-full bg-panel px-4 text-sm text-panel-soft group-data-[pure=true]:hidden sm:flex">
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
        {...(tour
          ? { 'aria-label': '3D-Ansicht von Schwabmünchen im Rundflug.' }
          : { tabIndex: 0, 'aria-label': '3D-Ansicht von Schwabmünchen. Ziehen, zoomen und drehen mit Maus, Finger oder Tastatur.', 'aria-describedby': 'stadt-tasten' })}
        className="peer absolute inset-0 block h-full w-full touch-none outline-offset-[-4px]"
      />
      {/* Nur bei Bedienung mit der Tastatur: Marke in der Mitte des freien Teils (dort wählt die Eingabetaste) und die Belegung */}
      <span aria-hidden="true" style={centre} className="pointer-events-none absolute left-1/2 top-1/2 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-lime shadow peer-focus-visible:block" />
      <p
        hidden={tour}
        id="stadt-tasten"
        style={centre === undefined ? undefined : { left: centre.left, top: `calc(${centre.top} + 2.25rem)` }}
        className="pointer-events-none absolute left-1/2 top-[calc(50%+2.25rem)] z-10 hidden w-max max-w-[min(92vw,30rem)] -translate-x-1/2 rounded-xl bg-panel/95 px-3 py-1.5 text-center text-sm text-panel-ink peer-focus-visible:block"
      >
        {KEY_HELP}
      </p>
      {cover === 'gone' ? null : <StartStill fading={cover === 'fading'} sky={skyState(weather)} onGone={coverGone} />}
      {state === 'loading' ? (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 z-[2] text-center">
          <span className="rounded-xl bg-panel/90 px-3 py-1 text-panel-soft">Die Stadt wird geladen …</span>
        </p>
      ) : null}
      {toolbar}
    </>
  );
}
