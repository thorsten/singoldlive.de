import { useEffect, useState } from 'react';
import type { BuildingPick } from '../../engine/pick';
import { addressesOf, loadAddresses, type Address, type AddressIndex } from '../../search/addressIndex';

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

/**
 * Angeklicktes Haus in der Tafel oben links: Adresse und Höhe, sonst nichts (docs/PLAN.md Abschnitt 7). Häuser nur aus
 * OSM haben eine geschätzte Höhe.
 */
export function PickedHouse({ pick, onClose }: { pick: BuildingPick; onClose: () => void }) {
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
  return (
    <section aria-label="Gewähltes Haus" aria-live="polite" className="relative mt-3 border-t border-panel-line pr-12 pt-3">
      <p className="font-bold">
        {list === null ? 'Haus' : list.length === 0 ? 'Ohne Adresse' : list.map((a) => `${a.street} ${a.number}`).join(', ')}
      </p>
      <p className="text-sm">{pick.estimated ? `etwa ${HEIGHT.format(pick.height)} m hoch (geschätzt)` : `${HEIGHT.format(pick.height)} m hoch`}</p>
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
