import { useEffect, useMemo, useRef, useState } from 'react';
import type { Block, LiveResponse, LiveValue } from '../api/types';
import { useApi } from '../api/useApi';
import { useRadar } from '../api/useRadar';
import { useNow } from '../api/useNow';
import { CityView, hasWebGl } from '../components/city/CityView';
import { ChargingList } from '../components/live/ChargingList';
import { Departures } from '../components/live/Departures';
import { EventList } from '../components/live/EventList';
import { Menu } from '../components/layout/Menu';
import { HouseFinder } from '../components/search/HouseFinder';
import { ChargingCard } from '../components/stage/ChargingCard';
import { HeadCard } from '../components/stage/HeadCard';
import { PickedHouse } from '../components/stage/PickedHouse';
import { PlaceCard } from '../components/stage/PlaceCard';
import { RadarMap } from '../components/stage/RadarMap';
import { RoutePlanner } from '../components/route/RoutePlanner';
import type { Mode } from '../engine/route/config';
import type { Endpoint, TripRequest } from '../engine/route/trip';
import type { EngineRoute } from '../engine/webgl/RouteLayer';
import { SourceLine } from '../components/stage/SourceLine';
import { ValueBar } from '../components/stage/ValueBar';
import { houseView, PLACES, startView, type View } from '../engine/camera';
import type { BuildingPick } from '../engine/pick';
import type { HomeRoof } from '../engine/solar';
import { embedded } from '../lib/format';
import { asOutdated, isOutdated } from '../lib/freshness';

/** Der Block in /api/live, aus dem ein Wert stammt: Quelle und Stand der Ansicht */
function blockOf(data: LiveResponse, key: LiveValue['key']): Block {
  return { station: data.trains, roofs: data.solar, charging: data.charging, sky: data.weather }[key];
}

const PILL = 'min-h-11 rounded-full bg-panel px-4 text-[15px] font-bold text-panel-ink';

/**
 * Startseite wie die Vorlage aus Claude Design (docs/PLAN.md Abschnitt 7): die Stadt füllt den ersten Bildschirm, oben
 * links Überschrift und Suche, oben rechts „Nur Stadt“, „Vollbild“ und das Menü (Seiten, alle Quellen), unten die vier Werte und die Quellenzeile.
 * Auf dem Telefon bleibt die Stadt frei: Suche hinter der Lupe, Werte in einer Zeile, keine Auswahl der Bildqualität.
 * Überschrift und Werte schreibt der Server ins erste HTML. Darunter Züge, Ladesäulen und Ereignisse als Text: Sie
 * stehen immer im HTML (docs/PLAN.md Abschnitt 7), sichtbar aber nur ohne 3D-Stadt oder wenn die Live-Daten fehlen.
 * Läuft die Stadt, zeigt sie dasselbe im Bild, und der Text bleibt für Screenreader. Ohne WebGL steht statt der Stadt
 * ein Standbild. Kommt keine neue Antwort mehr (kein Netz, die letzte stammt dann aus dem
 * Cache des Service Workers), steht der alte Stand klar gekennzeichnet da (lib/freshness.ts).
 */
export function HomePage() {
  const live = useApi<LiveResponse>('/api/live', 60_000, embedded<LiveResponse>('live-data'));
  const answer = live.status === 'ok' ? live.data : null;
  const now = useNow(30_000);
  const outdated = answer !== null && isOutdated(answer, now);
  const data = useMemo(() => (answer !== null && outdated ? asOutdated(answer) : answer), [answer, outdated]);
  const [target, setTarget] = useState<View | null>(null);
  const [place, setPlace] = useState<LiveValue['key'] | null>(null);
  // Das Raster lädt nur, wenn das Radar etwas meldet oder jemand „Himmel“ öffnet (docs/PLAN.md 3.7)
  const radar = useRadar(data?.rain ?? null, place === 'sky');
  const weather = useMemo(() => (data === null ? null : { ...data.weather, rain: data.rain ?? null }), [data]);
  const [picked, setPicked] = useState<BuildingPick | null>(null);
  // Angeklickte Ladesäule: nur die id, der Stand kommt mit jeder Antwort neu aus /api/live
  const [chargerId, setChargerId] = useState<string | null>(null);
  const [homeRoof, setHomeRoof] = useState<HomeRoof | null>(null);
  const [pure, setPure] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // Telefon: Das Suchfeld klappt erst mit der Lupe auf, damit die Tafel die Stadt nicht verdeckt
  const [searching, setSearching] = useState(false);
  // Ohne 3D-Stadt trägt der Text unter dem Bild Züge und Ladesäulen auch für Sehende
  const [flat, setFlat] = useState(() => !hasWebGl());
  const stage = useRef<HTMLDivElement>(null);
  // Routenplanung: Start, Ziel und Art nur im Zustand der Seite, nie in der URL oder im Netz
  const [trip, setTrip] = useState<TripRequest | null>(null);
  const [mode, setMode] = useState<Mode>('foot');
  const [route, setRoute] = useState<EngineRoute | null>(null);
  const clockNow = useMemo(() => new Date(now), [now]);
  const trainsForTrip = useMemo(() => (data === null ? null : { departures: data.trains.departures, stale: data.trains.stale }), [data]);
  const routeTo = (kind: 'from' | 'to' | 'station', end: Endpoint) => {
    setPicked(null);
    setChargerId(null);
    setPlace(null);
    setTrip((previous) => {
      const base: TripRequest = previous ?? { from: null, to: null, station: false, direction: 'east' };
      if (kind === 'from') {
        return { ...base, from: end };
      }
      if (kind === 'to') {
        return { ...base, to: end, station: false };
      }
      return { ...base, from: end, to: null, station: true };
    });
  };

  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  const wholeTown = () => {
    setPlace(null);
    setTarget(startView(window.innerWidth / Math.max(1, window.innerHeight)));
  };

  const shown = data?.values.find((value) => value.key === place);
  const charger = data?.charging.sites.find((site) => site.id === chargerId);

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

  return (
    <>
      <div ref={stage} data-pure={pure} className="group relative h-[100svh] min-h-[560px] overflow-hidden bg-panel text-panel-ink">
        <CityView
          weather={weather}
          radar={data?.rain?.stale === false ? radar.data : null}
          target={target}
          trains={data?.trains ?? null}
          charging={data?.charging ?? null}
          solarGlow={data?.solar.glow ?? null}
          onPick={(pick) => {
            setChargerId(null);
            setPicked(pick);
          }}
          onChargingPick={(id) => {
            setPicked(null);
            setChargerId(id);
          }}
          onHomeRoof={setHomeRoof}
          onOff={() => setFlat(true)}
          controls={controls}
          route={trip === null ? null : route}
        />
        <HeadCard
          headline={data === null ? 'Schwabmünchen, live' : data.headline.text}
          onHome={wholeTown}
          menu={<Menu className="sm:hidden" buttonClassName="-mr-2.5" />}
          action={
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
          }
        >
          {trip === null ? null : (
            <RoutePlanner
              request={trip}
              mode={mode}
              trains={trainsForTrip}
              now={clockNow}
              onMode={setMode}
              onDirection={(direction) => setTrip({ ...trip, direction })}
              onFrom={(from) => setTrip({ ...trip, from })}
              onRoute={setRoute}
              onClose={() => {
                setTrip(null);
                setRoute(null);
              }}
            />
          )}
          {picked === null ? null : <PickedHouse pick={picked} onClose={() => setPicked(null)} onRoute={routeTo} />}
          {charger === undefined || data === null ? null : <ChargingCard site={charger} block={data.charging} onClose={() => setChargerId(null)} />}
          {picked !== null || charger !== undefined || shown === undefined || data === null ? null : (
            <PlaceCard value={shown} block={blockOf(data, shown.key)} onClose={wholeTown}>
              {shown.key === 'sky' ? <RadarMap response={radar.data} loading={radar.loading} outlook={data.rain?.stale === false ? data.rain.text : null} now={now} /> : null}
            </PlaceCard>
          )}
          <HouseFinder
            open={searching}
            roof={homeRoof}
            onChosen={() => setSearching(false)}
            onRoute={routeTo}
            folded={trip !== null}
            onPlace={(found) => routeTo('to', { label: found.name, x: found.x, z: found.z })}
            onShow={(address) => {
              setPlace(null);
              setTarget(houseView(address.x, address.z));
            }}
          />
        </HeadCard>
        <ValueBar
          values={data?.values ?? []}
          active={place}
          onSelect={(key) => {
            setPicked(null);
            setChargerId(null);
            setPlace(key);
            setTarget({ ...PLACES[key] });
          }}
        />
        <SourceLine />
      </div>
      <div data-testid="textfassung" className={flat || live.status === 'error' ? 'container-page mt-6 grid gap-6 pb-10 lg:grid-cols-2' : 'sr-only'}>
        {live.status === 'error' ? <p className="card font-bold text-problem">Die Live-Daten konnten nicht geladen werden.</p> : null}
        {data === null ? null : <Departures trains={data.trains} />}
        {data === null ? null : <ChargingList charging={data.charging} />}
        <EventList />
      </div>
    </>
  );
}
