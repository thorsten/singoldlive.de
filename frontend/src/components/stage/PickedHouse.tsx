import { useEffect, useState } from 'react';
import type { BuildingPick } from '../../engine/pick';
import type { Endpoint } from '../../engine/route/trip';
import { addressesOf, loadAddresses, type Address, type AddressIndex } from '../../search/addressIndex';
import { RouteButtons } from '../route/RouteButtons';

const HEIGHT = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const POWER = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const MONTH = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** „2024-06“ → „Juni 2024“ */
function month(commissioned: string): string {
  return MONTH.format(new Date(`${commissioned}-01T00:00:00Z`));
}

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

/**
 * Angeklicktes Haus in der Tafel oben links: Adresse und Höhe (docs/PLAN.md Abschnitt 7). Häuser nur aus OSM haben
 * eine geschätzte Höhe. Liegen Module einer Anlage aus /api/plants auf dem Dach, stehen Name, Leistung und
 * Inbetriebnahme dabei, so wie das Register sie nennt; fehlt ein Feld, fehlt es auch hier.
 */
export function PickedHouse({
  pick,
  onClose,
  onRoute,
}: {
  pick: BuildingPick;
  onClose: () => void;
  /** „Von hier“, „Hierher“, „Zum Bahnhof“: Start oder Ziel eines Wegs */
  onRoute?: (kind: 'from' | 'to' | 'station', end: Endpoint) => void;
}) {
  const [found, setFound] = useState<{ pick: BuildingPick; list: Address[] } | null>(null);

  useEffect(() => {
    let current = true;
    addresses()
      .then((index) => {
        if (current) {
          setFound({ pick, list: addressesOf(index, pick) });
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [pick]);

  const list = found?.pick === pick ? found.list : null;
  const first = list?.[0];
  const label = list === null || list.length === 0 ? 'Haus ohne Adresse' : list.map((a) => `${a.street} ${a.number}`).join(', ');
  const end: Endpoint | null = first !== undefined ? { label, x: first.x, z: first.z } : pick.x !== undefined && pick.z !== undefined && list !== null ? { label, x: pick.x, z: pick.z } : null;
  return (
    <section aria-label="Gewähltes Haus" aria-live="polite" className="relative mt-3 border-t border-panel-line pr-12 pt-3">
      <p className="font-bold">
        {list === null ? 'Haus' : list.length === 0 ? 'Ohne Adresse' : list.map((a) => `${a.street} ${a.number}`).join(', ')}
      </p>
      <p className="text-sm">{pick.estimated ? `etwa ${HEIGHT.format(pick.height)} m hoch (geschätzt)` : `${HEIGHT.format(pick.height)} m hoch`}</p>
      {pick.plants === undefined || pick.plants.length === 0 ? null : (
        <>
          <ul aria-label="Solaranlagen auf diesem Dach" className="mt-2 text-sm">
            {pick.plants.map((plant) => (
              <li key={plant.id}>
                <span className="font-bold">{plant.name ?? 'Solaranlage'}</span>: {POWER.format(plant.kw)} kW Solar
                {plant.commissioned === null ? '' : `, in Betrieb seit ${month(plant.commissioned)}`}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Quelle: Marktstammdatenregister. Lage und Zahl der Module sind gezeichnet.</p>
        </>
      )}
      {onRoute === undefined || end === null ? null : <RouteButtons end={end} onRoute={onRoute} />}
      <button
        type="button"
        aria-label="Auswahl schließen"
        className="absolute right-0 top-2 h-11 w-11 rounded-full text-xl hover:bg-panel-raise"
        onClick={onClose}
      >
        ×
      </button>
    </section>
  );
}
