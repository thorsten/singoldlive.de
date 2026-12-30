import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Block, EventsResponse, LiveResponse, LiveValue } from '../api/types';
import { useApi } from '../api/useApi';
import { useRadar } from '../api/useRadar';
import { useNow } from '../api/useNow';
import { CityView, hasWebGl, viewCentre } from '../components/city/CityView';
import { ChargingList } from '../components/live/ChargingList';
import { Departures } from '../components/live/Departures';
import { EventList } from '../components/live/EventList';
import { EventsCard } from '../components/stage/EventsCard';
import { WarningsText } from '../components/live/WarningsText';
import { WarningAnnouncement, WarningBand, WarningLine } from '../components/warnings/WarningBand';
import { WarningCard } from '../components/warnings/WarningCard';
import { warningView } from '../lib/warnings';
import { Menu } from '../components/layout/Menu';
import { SearchField } from '../components/search/SearchField';
import { ChargingCard } from '../components/stage/ChargingCard';
import { BusStopCard } from '../components/stage/BusStopCard';
import { loadBusStops, parseRufbus, type BusStops } from '../engine/busStops';
import { HeadCard } from '../components/stage/HeadCard';
import { PlaceCard } from '../components/stage/PlaceCard';
import { RadarMap } from '../components/stage/RadarMap';
import { addresses, fromAddress, fromPick, houseEndpoint, houseTitle, osmAddress, sameHouse, type ChosenHouse, type HouseView } from '../components/house/chosen';
import { setChosenHouse } from '../report/report';
import { HouseCard } from '../components/house/HouseCard';
import { RouteView } from '../components/house/RouteView';
import { StageCard } from '../components/house/StageCard';
import type { Mode } from '../engine/route/config';
import type { Endpoint, TripRequest } from '../engine/route/trip';
import type { EngineRoute } from '../engine/webgl/RouteLayer';
import { SourceLine, SourceText } from '../components/stage/SourceLine';
import { ValueBar } from '../components/stage/ValueBar';
import { freeInsets, houseView, PLACES, startView, type Insets, type Target } from '../engine/camera';
import { roofPlants, type HomeRoof, type PlantsCollection } from '../engine/solar';
import { chargingSigns, OVERVIEW_SIGN, roofSigns, sortSites, splitSites } from '../engine/overview';
import type { Panel } from '../engine/signLayout';
import { loadPlants } from '../api/plants';
import { ChargingOverview } from '../components/stage/ChargingOverview';
import { RoofsCard } from '../components/stage/RoofsCard';
import { addressesOf } from '../search/addressIndex';
import { buildingHeight, HOME_EVENT, loadHome, loadHomeSettings, saveHome, saveHomeSettings } from '../search/house';
import { embedded } from '../lib/format';
import { asOutdated, isOutdated } from '../lib/freshness';
import type { PoiSignInput } from '../engine/poiSigns';
import type { Group } from '../places/pois';
import type { PlacesView } from '../components/places/PlacesFeature';
import type { Spot } from '../engine/shade/day';

// Filter „Orte“: Liste, Karte, Öffnungszeiten und pois-osm.json laden erst mit dem ersten Öffnen (eigenes Paket)
const PlacesFeature = lazy(() => import('../components/places/PlacesFeature'));
// „Wann habe ich Sonne?“: Karte, Schattenrechnung und ihr Worker laden erst mit dem ersten Öffnen (eigenes Paket)
const SunFeature = lazy(() => import('../components/sun/SunFeature'));

/** Der Block in /api/live, aus dem ein Wert stammt: Quelle und Stand der Ansicht */
function blockOf(data: LiveResponse, key: LiveValue['key']): Block {
  return { station: data.trains, roofs: data.solar, charging: data.charging, sky: data.weather }[key];
}

const PILL = 'min-h-11 rounded-full bg-panel px-4 text-[15px] font-bold text-panel-ink';

/** Höchstens eine Karte ist offen: Haus, Weg, Ort, Ladesäule, Bushaltestelle, die Orte mit Öffnungszeiten, die Wetterwarnung oder „Gerade passiert“ */
type Card =
  | { kind: 'warning' }
  | { kind: 'events' }
  | { kind: 'stop'; id: string }
  | { kind: 'places'; view: PlacesView }
  | { kind: 'house'; house: ChosenHouse; view: HouseView }
  | { kind: 'route' }
  | { kind: 'sun'; back: Card | null }
  | { kind: 'place'; key: LiveValue['key']; at?: readonly string[] | null }
  | { kind: 'charger'; id: string; back?: boolean };

const NO_TRIP: TripRequest = { from: null, to: null, station: false, direction: 'east' };

/** „Nicht mehr gemerkt · Rückgängig“: was vorher gemerkt war, samt Modulen und Dachrichtung */
interface Undo {
  previous: ReturnType<typeof loadHome>;
  text: string;
}

/**
 * Startseite wie die Vorlage aus Claude Design (docs/PLAN.md Abschnitt 7): die Stadt füllt den ersten Bildschirm, oben
 * links Überschrift und Suche, oben rechts „Nur Stadt“, „Vollbild“ und das Menü (Seiten, Link zu allen Quellen), unten die vier Werte und die Quellenzeile.
 * Auf dem Telefon bleibt die Stadt frei: Suche hinter der Lupe, Werte in einer Zeile, keine Auswahl der Bildqualität.
 * Überschrift und Werte schreibt der Server ins erste HTML. Darunter Züge, Ladesäulen und Ereignisse als Text: Sie
 * stehen immer im HTML (docs/PLAN.md Abschnitt 7), sichtbar aber nur ohne 3D-Stadt oder wenn die Live-Daten fehlen.
 * Läuft die Stadt, zeigt sie dasselbe im Bild, und der Text bleibt für Screenreader. Ohne WebGL steht statt der Stadt
 * ein Standbild. Kommt keine neue Antwort mehr (kein Netz, die letzte stammt dann aus dem
 * Cache des Service Workers), steht der alte Stand klar gekennzeichnet da (lib/freshness.ts).
 */
export function HomePage() {
  const live = useApi<LiveResponse>('/api/live', 60_000, embedded<LiveResponse>('live-data'));
  // Einmal für die Textfassung und für die Karte „Gerade passiert“
  const events = useApi<EventsResponse>('/api/events', 60_000);
  const answer = live.status === 'ok' ? live.data : null;
  const now = useNow(30_000);
  const outdated = answer !== null && isOutdated(answer, now);
  const data = useMemo(() => (answer !== null && outdated ? asOutdated(answer) : answer), [answer, outdated]);
  const [target, setTarget] = useState<Target | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const place = card?.kind === 'place' ? card.key : null;
  // Das Raster lädt nur, wenn das Radar etwas meldet oder jemand „Himmel“ öffnet (docs/PLAN.md 3.7)
  const radar = useRadar(data?.rain ?? null, place === 'sky');
  const weather = useMemo(() => (data === null ? null : { ...data.weather, rain: data.rain ?? null }), [data]);
  // Amtliche Wetterwarnungen: was gilt, sagt der Block der Antwort und die Uhr (lib/warnings.ts)
  const warnings = useMemo(() => (data === null ? null : warningView(data.warnings, now)), [data, now]);
  const warningOpen = card?.kind === 'warning';
  const [homeRoof, setHomeRoof] = useState<HomeRoof | null>(null);
  const [home, setHome] = useState(loadHome);
  const [settings, setSettings] = useState(loadHomeSettings);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [pure, setPure] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // Telefon: Das Suchfeld klappt erst mit der Lupe auf, damit der Kopf die Stadt nicht verdeckt
  const [searching, setSearching] = useState(false);
  // Ohne 3D-Stadt trägt der Text unter dem Bild Züge und Ladesäulen auch für Sehende
  const [flat, setFlat] = useState(() => !hasWebGl());
  const stage = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [insets, setInsets] = useState<Insets>({ top: 0, right: 0, bottom: 0, left: 0 });
  // Echte Rechtecke der Tafeln und Knöpfe: Darunter steht kein Schild, dazwischen liegt der Überblick (signLayout.ts)
  const [blocked, setBlocked] = useState<readonly Panel[]>([]);
  // Bei „Nur Stadt“ sperrt nur noch das Band einer Warnung hoher Stufe seine Fläche
  const [warned, setWarned] = useState<readonly Panel[]>([]);
  // Anlagen für die Ansicht „Dächer“: erst mit dem ersten Öffnen (die Stadt lädt dieselbe Antwort für die Module)
  const [plants, setPlants] = useState<PlantsCollection | null | 'none'>(null);
  const [roofPick, setRoofPick] = useState<{ id: string } | null>(null);
  // Wege: Start, Ziel und Art nur im Zustand der Seite, nie in der URL oder im Netz
  const [trip, setTrip] = useState<TripRequest>(NO_TRIP);
  const [field, setField] = useState<'from' | 'to'>('to');
  const [mode, setMode] = useState<Mode>('foot');
  const [route, setRoute] = useState<EngineRoute | null>(null);
  const clockNow = useMemo(() => new Date(now), [now]);
  // „Wann habe ich Sonne?“: Stelle, Vorschau des Lichts und der Zähler für „Bildmitte“; nur im Zustand der Seite
  const [sunSpot, setSunSpot] = useState<Spot | null>(null);
  const [sunLight, setSunLight] = useState<Date | null>(null);
  const [sunCentre, setSunCentre] = useState(0);
  // Filter „Orte“: Gruppe (null: kein Filter, kein Schild) und „nur offene“ (Voreinstellung)
  const [group, setGroup] = useState<Group | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [poiSigns, setPoiSigns] = useState<readonly PoiSignInput[] | null>(null);
  const [centre, setCentre] = useState<{ x: number; z: number } | null>(null);
  // Bushaltestellen (stops-osm.json, stops-avv.json) und Rufbus (/api/meta) erst mit der ersten gewählten Haltestelle
  const [busStops, setBusStops] = useState<BusStops | null>(null);
  const [meta, setMeta] = useState<unknown>(null);
  const stopId = card?.kind === 'stop' ? card.id : null;
  useEffect(() => {
    if (stopId === null) {
      return undefined;
    }
    let current = true;
    void loadBusStops().then((loaded) => current && setBusStops(loaded));
    if (meta === null) {
      fetch('/api/meta', { headers: { Accept: 'application/json' } })
        .then((response) => (response.ok ? (response.json() as Promise<unknown>) : {}))
        .then((data) => current && setMeta(data))
        .catch(() => current && setMeta({}));
    }
    return () => {
      current = false;
    };
  }, [stopId, meta]);
  const trainsForTrip = useMemo(() => (data === null ? null : { departures: data.trains.departures, stale: data.trains.stale }), [data]);

  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  // Gemerktes Haus und seine Einstellungen: auch nach Rückgängig oder aus einem anderen Tab
  useEffect(() => {
    const update = () => {
      setHome(loadHome());
      setSettings(loadHomeSettings());
    };
    window.addEventListener(HOME_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(HOME_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);

  useEffect(() => {
    if (undo === null) {
      return undefined;
    }
    const timer = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  // Freie Fläche für die Kamera: was Kopf, Karte und Werte verdecken (camera.ts, freeInsets)
  const measure = useCallback(() => {
    const box = stage.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) {
      return;
    }
    const rects = [headRef.current?.firstElementChild ?? null, cardRef.current, stage.current?.querySelector('dl') ?? null]
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element.offsetParent !== null)
      .map((element) => element.getBoundingClientRect());
    const next = freeInsets({ left: box.left, top: box.top, width: box.width, height: box.height }, rects);
    // Gleiche Werte, gleicher Zustand: Gemessen wird nach jedem Zeichnen der Seite
    setInsets((previous) => (previous.top === next.top && previous.right === next.right && previous.bottom === next.bottom && previous.left === next.left ? previous : next));
    const round = (value: number) => Math.round(value);
    // Telefon: Das Band der Wetterwarnung steht unter der Kopfleiste, wie hoch sie auch ist (Suche offen); Hinweise
    // („Rückgängig“, „Wann habe ich Sonne?“) rücken unter das Band. Ohne Band bleibt alles, wo es war
    const head = headRef.current?.firstElementChild;
    const band = stage.current?.querySelector<HTMLElement>('[data-block="warning"]') ?? null;
    const bandBox = band !== null && band.offsetParent !== null ? band.getBoundingClientRect() : null;
    const style = stage.current?.style;
    style?.setProperty('--head-bottom', `${head instanceof HTMLElement && head.offsetParent !== null ? round(head.getBoundingClientRect().bottom - box.top) : 4}px`);
    if (bandBox === null) {
      style?.removeProperty('--below-head');
      style?.removeProperty('--band-space');
    } else {
      style?.setProperty('--below-head', `${round(bandBox.bottom - box.top) + 6}px`);
      style?.setProperty('--band-space', `${round(bandBox.height) + 8}px`);
    }
    // data-block="passing" (Menü): nur vorübergehend offen, die Schilder daneben bleiben stehen (engine/signLayout.ts)
    const panels: Panel[] = [...(stage.current?.querySelectorAll<HTMLElement>('[data-block]') ?? [])]
      .map((element) => ({ rect: element.getBoundingClientRect(), passing: element.dataset['block'] === 'passing' }))
      .filter(({ rect }) => rect.width > 0 && rect.height > 0)
      .map(({ rect, passing }) => ({
        left: round(rect.left - box.left),
        top: round(rect.top - box.top),
        right: round(rect.right - box.left),
        bottom: round(rect.bottom - box.top),
        ...(passing ? { passing } : {}),
      }));
    // Ist die Bühne höher als das Fenster (flaches Telefon quer), zählt der Teil unter dem Rand nicht zum freien Bild
    if (box.bottom > window.innerHeight + 1) {
      panels.push({ left: 0, top: round(window.innerHeight - box.top), right: round(box.width), bottom: round(box.height) });
    }
    setBlocked((previous) => (JSON.stringify(previous) === JSON.stringify(panels) ? previous : panels));
    const kept: Panel[] = bandBox === null ? [] : [{ left: round(bandBox.left - box.left), top: round(bandBox.top - box.top), right: round(bandBox.right - box.left), bottom: round(bandBox.bottom - box.top) }];
    setWarned((previous) => (JSON.stringify(previous) === JSON.stringify(kept) ? previous : kept));
  }, []);
  // Nach jedem Zeichnen der Seite neu messen (Karte auf und zu, Suche, „Nur Stadt“) und bei jeder Größenänderung einer
  // Tafel; ein Klick oder Tastendruck kann eine Tafel öffnen, die React hier nicht kennt (Menü, Bildqualität)
  useLayoutEffect(() => {
    measure();
    const root = stage.current;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [root, headRef.current?.firstElementChild, cardRef.current, ...(root?.querySelectorAll('[data-block]') ?? [])]) {
      if (element instanceof Element) {
        observer?.observe(element);
      }
    }
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    root?.addEventListener('click', later);
    root?.addEventListener('keyup', later);
    // Das Blatt gleitet beim Öffnen 24 px herein (.sheet): erst danach steht sein Rechteck
    root?.addEventListener('animationend', later);
    window.addEventListener('scroll', later, { passive: true });
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      root?.removeEventListener('click', later);
      root?.removeEventListener('keyup', later);
      root?.removeEventListener('animationend', later);
      window.removeEventListener('scroll', later);
    };
  });

  const house = card?.kind === 'house' ? card.house : null;
  // Adressen und Höhe des gewählten Hauses nachladen
  useEffect(() => {
    if (house === null) {
      return undefined;
    }
    let current = true;
    const update = (patch: Partial<ChosenHouse>) =>
      setCard((previous) => (current && previous?.kind === 'house' && previous.house === house ? { ...previous, house: { ...house, ...patch } } : previous));
    if (house.addresses === null) {
      addresses()
        .then((index) => {
          const ref = house.buildings[0];
          const list = ref === undefined ? [] : addressesOf(index, ref);
          const first = list[0];
          update({ addresses: list, ...(Number.isFinite(house.x) || first === undefined ? {} : { x: first.x, z: first.z }) });
        })
        .catch(() => update({ addresses: [] }));
    } else if (house.height === null) {
      const first = house.addresses[0];
      if (first === undefined) {
        update({ height: 'none' });
      } else {
        void buildingHeight(first).then((height) => update({ height: height ?? 'none' }));
      }
    }
    return () => {
      current = false;
    };
  }, [house]);

  const isHome = house !== null && home !== null && sameHouse(house, home);

  // „Fehler gefunden?“ muss wissen, ob ein Haus offen ist: dann geht ohne eigenen Schalter weder Adresse noch genaue Lage mit
  const chosenAddress = house === null ? null : house.addresses === null || house.addresses.length === 0 ? null : houseTitle(house);
  useEffect(() => {
    setChosenHouse(house === null ? null : { address: chosenAddress });
    return () => setChosenHouse(null);
  }, [house === null, chosenAddress]);

  const open = (next: Card | null) => {
    // Wer die Orte verlässt, beendet den Filter: Die Schilder verschwinden
    if (next?.kind !== 'places') {
      setGroup(null);
    } else if (card?.kind !== 'places') {
      setCentre(viewCentre());
    }
    setCard(next);
    setTrip(NO_TRIP);
    setRoute(null);
    setField('to');
    // Die Stelle und die Vorschau gehören zur Karte „Wann habe ich Sonne?“: Mit ihr gehen sie
    setSunSpot(null);
    setSunLight(null);
    setSunCentre(0);
  };
  /** „Wann habe ich Sonne?“ aus der Karte eines Hauses oder Orts; zurück führt wieder dorthin */
  const openSun = () => {
    const back = card;
    const filter = group;
    open({ kind: 'sun', back });
    // Kam die Frage aus den Orten, bleibt ihr Filter für den Rückweg stehen
    setGroup(filter);
  };
  const openHouse = (chosen: ChosenHouse, fly: 'house' | 'keep' | null) => {
    open({ kind: 'house', house: chosen, view: 'start' });
    if (fly !== null && Number.isFinite(chosen.x)) {
      setTarget({ ...houseView(chosen.x, chosen.z), framed: fly });
    }
  };
  const showView = (view: HouseView) => {
    if (card?.kind !== 'house') {
      return;
    }
    const from = houseEndpoint(card.house);
    setCard({ ...card, view });
    setRoute(null);
    setTrip(view === 'station' ? { ...NO_TRIP, from, station: true } : view === 'route' ? { ...NO_TRIP, from } : NO_TRIP);
    setField('to');
  };
  const close = () => open(null);
  const wholeTown = () => {
    close();
    setTarget(startView(window.innerWidth / Math.max(1, window.innerHeight)));
  };

  const toggleHome = () => {
    if (house === null) {
      return;
    }
    const previous = loadHome();
    if (isHome) {
      saveHome(null);
      setUndo({ previous, text: 'Nicht mehr gemerkt' });
      return;
    }
    const first = house.addresses?.[0];
    if (first === undefined) {
      return;
    }
    // Nur die Adresse: Einstellungen eines früher gemerkten Hauses wandern nicht mit
    const { street, number, x, z, buildings, sources } = first;
    saveHome({ street, number, x, z, buildings, sources });
    setUndo(previous === null ? null : { previous, text: `${previous.street} ${previous.number} nicht mehr gemerkt` });
  };

  // Weg zu einem Ort oder einer Haltestelle: vom gemerkten Haus, sonst ist der Start noch offen
  const walkTo = (to: { name: string; x: number; z: number }) => {
    open({ kind: 'route' });
    setTrip({ ...NO_TRIP, from: home === null ? null : { label: `Mein Haus, ${home.street} ${home.number}`, x: home.x, z: home.z }, to: { label: to.name, x: to.x, z: to.z } });
    setField('from');
  };

  const openPoi = (poi: { id: string; x: number; z: number }, back: boolean) => {
    open({ kind: 'places', view: { kind: 'poi', id: poi.id, back } });
    setTarget({ ...houseView(poi.x, poi.z), framed: 'house' });
  };
  const placesOpen = card?.kind === 'places';

  // Überblick „Ladesäulen“: alle Standorte in der Stadt, ein Ort ein Zeichen (engine/overview.ts)
  const chargingBlock = data?.charging ?? null;
  const sites = useMemo(() => splitSites(chargingBlock?.sites ?? [], chargingBlock?.stale ?? true), [chargingBlock]);
  const chargingView = useMemo(() => chargingSigns(sites.inside), [sites]);
  const homeAt = useMemo(() => (home === null ? null : { x: home.x, z: home.z }), [home?.x, home?.z]);
  const siteList = useMemo(() => sortSites(sites.inside, homeAt), [sites, homeAt]);
  // Überblick „Dächer“: alle Dachanlagen, die /api/plants einzeln ausweist, nie private
  useEffect(() => {
    if (place !== 'roofs' || (plants !== null && plants !== 'none')) {
      return undefined;
    }
    let current = true;
    void loadPlants().then((loaded) => current && setPlants(loaded ?? 'none'));
    return () => {
      current = false;
    };
  }, [place, plants]);
  const roofView = useMemo(() => (plants === null || plants === 'none' ? null : roofSigns(roofPlants(plants))), [plants]);
  const viewSigns = place === 'charging' ? chargingView : place === 'roofs' ? roofView : null;
  // Nur wenn sich die Orte ändern, rückt die Kamera neu: Die Antwort kommt jede Minute, die Orte bleiben
  const spotKey = viewSigns === null ? null : `${place} ${viewSigns.spots.map((spot) => `${Math.round(spot.x)},${Math.round(spot.z)}`).join(';')}`;
  const overview = useMemo(
    () => (viewSigns === null ? null : { points: viewSigns.spots.map((spot) => ({ x: spot.x, z: spot.z })), hide: place === 'charging' ? ('charging' as const) : null, sign: place === 'charging' ? OVERVIEW_SIGN.charging : OVERVIEW_SIGN.roofs }),
    [spotKey],
  );
  const openCharger = (id: string, back: boolean) => {
    const entry = sites.inside.find((candidate) => candidate.site.id === id);
    open({ kind: 'charger', id, back });
    if (entry !== undefined) {
      setTarget({ ...houseView(entry.x, entry.z), framed: 'house' });
    }
  };
  /** Tipp auf ein Schild des Überblicks: ein Standort öffnet seine Karte, ein Ort mit mehreren zeigt sie in der Liste */
  const pickSpot = (ids: readonly string[]) => {
    if (place === 'charging') {
      const members = chargingView.spots.filter((spot) => ids.includes(spot.id)).flatMap((spot) => spot.members);
      const [only] = members;
      if (members.length === 1 && only !== undefined) {
        openCharger(only.site.id, true);
      } else if (members.length > 1) {
        setCard({ kind: 'place', key: 'charging', at: members.map((member) => member.site.id) });
      }
    } else if (place === 'roofs') {
      const [first] = ids;
      if (first !== undefined) {
        setRoofPick({ id: first });
      }
    }
  };

  const fillField = (end: Endpoint) => {
    setTrip((previous) => {
      const empty: 'from' | 'to' | null = previous.from === null ? 'from' : previous.to === null ? 'to' : null;
      const key = empty ?? field;
      return { ...previous, [key]: end };
    });
  };

  const shown = data?.values.find((value) => value.key === place);
  const busStop = stopId === null ? undefined : busStops?.stops.find((stop) => stop.id === stopId);
  const charger = card?.kind === 'charger' ? data?.charging.sites.find((site) => site.id === card.id) : undefined;
  const chargerBack = card?.kind === 'charger' && card.back === true;
  const routing = (card?.kind === 'house' && (card.view === 'station' || card.view === 'route')) || card?.kind === 'route';
  const free = {
    active: field,
    onActive: setField,
    onFrom: (from: Endpoint) => setTrip((previous) => ({ ...previous, from })),
    onTo: (to: Endpoint) => setTrip((previous) => ({ ...previous, to })),
    onSwap: () => setTrip((previous) => ({ ...previous, from: previous.to, to: previous.from })),
  };
  const routeProps = {
    request: trip,
    mode,
    trains: trainsForTrip,
    now: clockNow,
    onMode: setMode,
    onDirection: (direction: TripRequest['direction']) => setTrip((previous) => ({ ...previous, direction })),
    onRoute: setRoute,
  };

  const controls = (
    <>
      <button type="button" aria-pressed={pure} className={PILL} onClick={() => setPure((value) => !value)}>
        Nur Stadt
      </button>
      {document.fullscreenEnabled ? (
        <button
          type="button"
          className={`${PILL} group-data-[pure=true]:hidden`}
          onClick={() => {
            if (document.fullscreenElement === null) {
              void stage.current?.requestFullscreen();
            } else {
              void document.exitFullscreen();
            }
          }}
        >
          {fullscreen ? 'Vollbild beenden' : 'Vollbild'}
        </button>
      ) : null}
      <Menu className="group-data-[pure=true]:hidden max-sm:hidden" buttonClassName="bg-panel text-panel-ink" />
    </>
  );

  let shownCard = null;
  if (card?.kind === 'warning' && warnings !== null) {
    shownCard = <WarningCard cardRef={cardRef} view={warnings} onClose={close} />;
  } else if (card?.kind === 'events') {
    shownCard = <EventsCard cardRef={cardRef} events={events} onClose={close} />;
  } else if (card?.kind === 'house') {
    shownCard = (
      <HouseCard
        cardRef={cardRef}
        house={card.house}
        view={card.view}
        home={isHome}
        roof={isHome ? homeRoof : null}
        settings={settings}
        onView={showView}
        onClose={close}
        onStar={toggleHome}
        onFly={() => setTarget({ ...houseView(card.house.x, card.house.z), framed: 'house' })}
        onSettings={(next) => {
          saveHomeSettings(next);
          setSettings(next);
        }}
        onSun={flat ? undefined : openSun}
        route={{ ...routeProps, free }}
      />
    );
  } else if (card?.kind === 'route') {
    shownCard = (
      <StageCard cardRef={cardRef} label="Weg" title="Weg" closeLabel="Weg schließen" onClose={close} footer={<SourceText />}>
        <div className="mt-2">
          <RouteView {...routeProps} free={free} />
        </div>
      </StageCard>
    );
  } else if (card?.kind === 'places') {
    shownCard = (
      <Suspense fallback={null}>
        <PlacesFeature
          cardRef={cardRef}
          view={card.view}
          group={group}
          onlyOpen={onlyOpen}
          now={clockNow}
          home={home === null ? null : { x: home.x, z: home.z }}
          centre={centre}
          onGroup={setGroup}
          onOnlyOpen={setOnlyOpen}
          onOpen={(poi) => openPoi(poi, true)}
          onList={(at) => setCard({ kind: 'places', view: { kind: 'list', at } })}
          onClose={close}
          onWalk={(to) => {
            setMode('foot');
            walkTo(to);
          }}
          onSigns={setPoiSigns}
          onSun={flat ? undefined : openSun}
        />
      </Suspense>
    );
  } else if (card?.kind === 'sun') {
    const back = card.back;
    shownCard = (
      <Suspense fallback={null}>
        <SunFeature
          cardRef={cardRef}
          spot={sunSpot}
          now={clockNow}
          bannerHost={stage.current}
          onClose={close}
          onBack={
            back === null
              ? null
              : () => {
                  setCard(back);
                  setSunSpot(null);
                  setSunLight(null);
                  setSunCentre(0);
                }
          }
          backLabel={back?.kind === 'house' ? 'Zurück zum Haus' : 'Zurück zum Ort'}
          onPreview={setSunLight}
          onCentre={() => setSunCentre((count) => count + 1)}
        />
      </Suspense>
    );
  } else if (busStop !== undefined && busStops !== null) {
    shownCard = (
      <BusStopCard
        cardRef={cardRef}
        stop={busStop}
        timetable={busStops.timetable}
        rufbus={parseRufbus(typeof meta === 'object' && meta !== null ? (meta as { rufbus?: unknown }).rufbus : null)}
        now={clockNow}
        onClose={close}
        onWalk={() => {
          setMode('foot');
          walkTo({ name: `Bushaltestelle ${busStop.name}`, x: busStop.x, z: busStop.z });
        }}
      />
    );
  } else if (charger !== undefined && data !== null) {
    shownCard = (
      <div ref={(element) => void (cardRef.current = element?.firstElementChild instanceof HTMLElement ? element.firstElementChild : null)} className="contents">
        <ChargingCard
          site={charger}
          block={data.charging}
          onClose={close}
          onBack={chargerBack ? () => open({ kind: 'place', key: 'charging' }) : null}
          rough={[...sites.inside, ...sites.outside].some((entry) => entry.site.id === charger.id && entry.rough)}
        />
      </div>
    );
  } else if (shown?.key === 'charging' && data !== null) {
    shownCard = (
      <ChargingOverview
        cardRef={cardRef}
        charging={data.charging}
        inside={siteList}
        outside={sites.outside}
        at={card?.kind === 'place' ? (card.at ?? null) : null}
        fromHome={home !== null}
        onOpen={(entry) => openCharger(entry.site.id, true)}
        onAll={() => setCard({ kind: 'place', key: 'charging' })}
        onClose={wholeTown}
      />
    );
  } else if (shown?.key === 'roofs' && data !== null) {
    shownCard = (
      <RoofsCard
        cardRef={cardRef}
        value={shown}
        solar={data.solar}
        sunElevation={data.weather.sun?.elevation ?? null}
        roofs={plants === 'none' ? 'none' : (roofView?.spots.length ?? null)}
        onClose={wholeTown}
      />
    );
  } else if (shown !== undefined && (shown.key === 'station' || shown.key === 'sky') && data !== null) {
    const value = { ...shown, key: shown.key };
    shownCard = (
      <div ref={(element) => void (cardRef.current = element?.firstElementChild instanceof HTMLElement ? element.firstElementChild : null)} className="contents">
        <PlaceCard value={value} block={blockOf(data, shown.key)} onClose={wholeTown}>
          {shown.key === 'sky' ? <RadarMap response={radar.data} loading={radar.loading} outlook={data.rain?.stale === false ? data.rain.text : null} now={now} /> : null}
          {shown.key === 'sky' && warnings !== null ? <WarningLine view={warnings} onOpen={() => open({ kind: 'warning' })} /> : null}
        </PlaceCard>
      </div>
    );
  }
  const carded = shownCard !== null;
  const sunView = useMemo(() => (card?.kind === 'sun' ? { spot: sunSpot, light: sunLight, centre: sunCentre } : null), [card?.kind === 'sun', sunSpot, sunLight, sunCentre]);

  return (
    <>
      <div ref={stage} data-pure={pure} data-carded={carded} className="city-veil group relative h-[100svh] min-h-[560px] overflow-hidden bg-panel text-panel-ink">
        <CityView
          weather={weather}
          radar={data?.rain?.stale === false ? radar.data : null}
          target={target}
          insets={insets}
          blocked={pure ? warned : blocked}
          selected={card?.kind === 'charger' ? `charging:${card.id}` : card?.kind === 'stop' ? `stop:${card.id}` : card?.kind === 'places' && card.view.kind === 'poi' ? `poi:${card.view.id}` : null}
          overview={overview}
          roofPick={roofPick}
          onRoofPick={(pick) => openHouse(fromPick(pick), 'house')}
          trains={data?.trains ?? null}
          charging={data?.charging ?? null}
          solarGlow={data?.solar.glow ?? null}
          onPick={(pick) => {
            // Klick daneben schließt das Haus, nicht aber Ort, Ladesäule oder einen Weg in Arbeit
            if (pick === null) {
              if (card?.kind === 'house' && card.view === 'start') {
                close();
              }
              return;
            }
            const chosen = fromPick(pick);
            // Bei „Anderer Weg“ füllt ein Klick das leere oder das aktive Feld, statt ein neues Haus zu öffnen
            if ((card?.kind === 'house' && card.view === 'route') || card?.kind === 'route') {
              void addresses()
                .then((index) => {
                  const ref = chosen.buildings[0];
                  const first = ref === undefined ? undefined : addressesOf(index, ref)[0];
                  if (first !== undefined) {
                    fillField({ label: `${first.street} ${first.number}`, x: first.x, z: first.z });
                  } else if (Number.isFinite(chosen.x)) {
                    fillField({ label: 'Haus ohne Adresse', x: chosen.x, z: chosen.z });
                  }
                })
                .catch(() => undefined);
              return;
            }
            openHouse(chosen, 'keep');
          }}
          onChargingPick={(id) => open({ kind: 'charger', id })}
          onStopPick={(id) => open({ kind: 'stop', id })}
          pois={placesOpen ? poiSigns : (viewSigns?.signs ?? null)}
          poiGroup={placesOpen ? undefined : viewSigns?.group}
          onPoiPick={(id) => {
            if (!placesOpen) {
              pickSpot([id]);
              return;
            }
            const sign = poiSigns?.find((entry) => entry.id === id);
            if (sign !== undefined) {
              openPoi(sign, true);
            }
          }}
          onPoiCluster={(ids) => (placesOpen ? open({ kind: 'places', view: { kind: 'list', at: ids } }) : pickSpot(ids))}
          onHomePick={() => {
            const stored = loadHome();
            if (stored !== null) {
              openHouse(fromAddress(stored), 'house');
            }
          }}
          onHomeRoof={setHomeRoof}
          onOff={() => setFlat(true)}
          controls={controls}
          route={routing ? route : null}
          sun={sunView}
          onSpotPick={setSunSpot}
        />
        <div className="max-sm:contents sm:absolute sm:left-4 sm:top-4 sm:z-10 sm:flex sm:w-[376px] sm:flex-col sm:gap-2">
          <div ref={headRef} className="contents">
            <HeadCard
              headline={data === null ? 'Schwabmünchen, live' : data.headline.text}
              short={data === null ? 'Schwabmünchen, live' : (data.headline.short ?? data.headline.text)}
              compact={carded}
              onHome={wholeTown}
              onEvents={() => (card?.kind === 'events' ? close() : open({ kind: 'events' }))}
              eventsOpen={card?.kind === 'events'}
              menu={<Menu className="sm:hidden" buttonClassName="-mr-0.5" />}
              action={
                <>
                  {/* Telefon: Zeichen mit dem Wort darunter in 44 × 44 px, damit die Überschrift Platz behält; sonst eine Pille */}
                  <button
                    type="button"
                    aria-pressed={placesOpen}
                    className="inline-flex items-center justify-center rounded-full font-bold aria-pressed:bg-lime aria-pressed:text-panel max-sm:size-11 max-sm:flex-col max-sm:gap-px max-sm:text-[10px] max-sm:leading-none sm:mr-2.5 sm:min-h-11 sm:border sm:border-panel-line sm:px-3.5 sm:text-[15px] sm:aria-pressed:border-lime"
                    onClick={() => (placesOpen ? close() : open({ kind: 'places', view: { kind: 'list', at: null } }))}
                  >
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="sm:hidden">
                      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" />
                      <circle cx="12" cy="10" r="2.3" />
                    </svg>
                    Orte
                  </button>
                  <button
                    type="button"
                    aria-expanded={searching}
                    aria-controls="adresse"
                    aria-label={searching ? 'Suche schließen' : 'Suche öffnen'}
                    className="grid size-11 place-items-center rounded-full sm:hidden"
                    onClick={() => setSearching((value) => !value)}
                  >
                    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <circle cx="10.5" cy="10.5" r="6.5" />
                      <path d="m15.5 15.5 5 5" />
                    </svg>
                  </button>
                </>
              }
              search={
                <SearchField
                  open={searching}
                  onAddress={(address) => {
                    setSearching(false);
                    openHouse(fromAddress(address), 'house');
                  }}
                  onPlace={(found) => {
                    setSearching(false);
                    walkTo(found);
                  }}
                  onPoi={(found) => {
                    setSearching(false);
                    openPoi(found, false);
                  }}
                />
              }
            />
          </div>
          {warnings === null ? null : <WarningBand view={warnings} open={warningOpen} onToggle={() => (warningOpen ? close() : open({ kind: 'warning' }))} />}
          {warnings === null ? null : <WarningAnnouncement view={warnings} />}
          {shownCard}
        </div>
        {undo === null ? null : (
          <div
            role="status"
            data-block=""
            className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl bg-panel py-0.5 pl-4 pr-1.5 text-panel-ink max-sm:top-[var(--below-head,78px)] sm:bottom-[150px] sm:gap-3 sm:py-1 sm:pl-[18px] sm:pr-2"
          >
            {undo.text}
            <button
              type="button"
              className="min-h-11 px-2.5 font-bold text-lime"
              onClick={() => {
                saveHome(undo.previous);
                setUndo(null);
              }}
            >
              Rückgängig
            </button>
          </div>
        )}
        <ValueBar
          values={data?.values ?? []}
          active={place}
          carded={carded}
          onSelect={(key) => {
            // Ein zweiter Klick auf denselben Wert schließt die Ansicht und zeigt wieder die ganze Stadt
            if (place === key) {
              wholeTown();
              return;
            }
            open({ kind: 'place', key });
            // Bahnhof und Himmel haben einen festen Blick; Ladesäulen und Dächer zeigt der Überblick (overview)
            if (key === 'station' || key === 'sky') {
              setTarget({ ...PLACES[key] });
            }
          }}
        />
        <SourceLine carded={carded} osmAddress={house !== null && osmAddress(house)} />
      </div>
      <div data-testid="textfassung" className={flat || live.status === 'error' ? 'container-page mt-6 grid gap-6 pb-10 lg:grid-cols-2' : 'sr-only'}>
        {live.status === 'error' ? <p className="card font-bold text-problem">Die Live-Daten konnten nicht geladen werden.</p> : null}
        {warnings === null ? null : <WarningsText view={warnings} />}
        {data === null ? null : <Departures trains={data.trains} />}
        {data === null ? null : <ChargingList charging={data.charging} />}
        <EventList events={events} />
      </div>
    </>
  );
}
