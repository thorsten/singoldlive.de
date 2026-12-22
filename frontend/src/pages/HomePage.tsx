import { useState } from 'react';
import type { LiveResponse } from '../api/types';
import { useApi } from '../api/useApi';
import { CityView } from '../components/city/CityView';
import { ChargingList } from '../components/live/ChargingList';
import { Departures } from '../components/live/Departures';
import { EventList } from '../components/live/EventList';
import { HouseFinder } from '../components/search/HouseFinder';
import { LiveHero } from '../components/live/LiveHero';
import { houseView, type View } from '../engine/camera';
import { embedded } from '../lib/format';

/**
 * Startseite: Überschrift und vier Werte (vom Server vorgerendert), die Stadt in 3D, darunter Züge, Ladesäulen,
 * Ereignisse und „Mein Haus“ als Text. Ohne WebGL bleibt nur der Text, er trägt alles.
 */
export function HomePage() {
  const live = useApi<LiveResponse>('/api/live', 60_000, embedded<LiveResponse>('live-data'));
  const data = live.status === 'ok' ? live.data : null;
  const [target, setTarget] = useState<View | null>(null);

  return (
    <>
      <LiveHero live={data} />
      <CityView
        snowing={data?.weather.snowing ?? false}
        target={target}
        trains={data?.trains ?? null}
        charging={data?.charging ?? null}
        solarGlow={data?.solar.glow ?? null}
      />
      <div className="container-page mt-6 grid gap-6 lg:grid-cols-2">
        {live.status === 'error' ? <p className="card font-bold text-problem">Die Live-Daten konnten nicht geladen werden.</p> : null}
        {data === null ? null : <Departures trains={data.trains} />}
        {data === null ? null : <ChargingList charging={data.charging} />}
        <EventList />
        <HouseFinder onShow={(address) => setTarget(houseView(address.x, address.z))} />
      </div>
    </>
  );
}
