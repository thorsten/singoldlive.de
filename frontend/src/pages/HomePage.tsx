import type { LiveResponse } from '../api/types';
import { useApi } from '../api/useApi';
import { ChargingList } from '../components/live/ChargingList';
import { Departures } from '../components/live/Departures';
import { EventList } from '../components/live/EventList';
import { HouseFinder } from '../components/search/HouseFinder';
import { LiveHero } from '../components/live/LiveHero';
import { embedded } from '../lib/format';

/**
 * Startseite ohne 3D: Überschrift und vier Werte (vom Server vorgerendert), darunter Züge, Ladesäulen und Ereignisse
 * als Text. Die Stadt kommt mit der Engine (docs/PLAN.md Phase 3) darüber; dieser Text bleibt als Fassung ohne WebGL.
 */
export function HomePage() {
  const live = useApi<LiveResponse>('/api/live', 60_000, embedded<LiveResponse>('live-data'));
  const data = live.status === 'ok' ? live.data : null;

  return (
    <>
      <LiveHero live={data} />
      <div className="container-page mt-6 grid gap-6 lg:grid-cols-2">
        {live.status === 'error' ? <p className="card font-bold text-problem">Die Live-Daten konnten nicht geladen werden.</p> : null}
        {data === null ? null : <Departures trains={data.trains} />}
        {data === null ? null : <ChargingList charging={data.charging} />}
        <EventList />
        <HouseFinder />
      </div>
    </>
  );
}
