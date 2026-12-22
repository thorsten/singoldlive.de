import { useEffect, useRef, useState } from 'react';
import { loadAddresses, search, type Address, type AddressIndex } from '../../search/addressIndex';
import { buildingHeight, loadHome, saveHome } from '../../search/house';

const HEIGHT = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SOURCE: Record<'lod2' | 'osm', string> = {
  lod2: 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (CC BY 4.0)',
  osm: '© OpenStreetMap-Mitwirkende (ODbL)',
};

type IndexState = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ok'; index: AddressIndex };

/**
 * Adresse suchen und als „Mein Haus“ merken (docs/PLAN.md Phase 6). Die Adressdateien laden erst beim ersten Tippen,
 * das gemerkte Haus liegt nur im localStorage. Mit onShow fliegt die Stadt hin.
 */
export function HouseFinder({ onShow }: { onShow?: (address: Address) => void } = {}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<IndexState>({ status: 'idle' });
  const [selected, setSelected] = useState<Address | null>(() => loadHome());
  const [home, setHome] = useState<Address | null>(() => loadHome());
  const [height, setHeight] = useState<number | null>(null);
  const started = useRef(false);

  const ensureIndex = () => {
    if (started.current) {
      return;
    }
    started.current = true;
    setIndex({ status: 'loading' });
    loadAddresses()
      .then((loaded) => setIndex({ status: 'ok', index: loaded }))
      .catch(() => setIndex({ status: 'error' }));
  };

  useEffect(() => {
    if (selected === null) {
      return undefined;
    }
    let current = true;
    setHeight(null);
    void buildingHeight(selected).then((value) => {
      if (current) {
        setHeight(value);
      }
    });
    return () => {
      current = false;
    };
  }, [selected]);

  const hits = index.status === 'ok' && query.trim().length >= 2 ? search(index.index, query) : [];
  const isHome = selected !== null && home !== null && selected.street === home.street && selected.number === home.number;

  return (
    <div className="mt-2.5">
      <input
        id="adresse"
        type="search"
        autoComplete="off"
        aria-label="Adresse suchen"
        placeholder="Straße und Hausnummer suchen"
        value={query}
        onFocus={ensureIndex}
        onChange={(event) => {
          ensureIndex();
          setQuery(event.target.value);
        }}
        className="min-h-11 w-full rounded-full border border-panel-line bg-panel-field px-3.5 text-panel-ink placeholder:text-panel-soft focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-lime"
      />
      {index.status === 'loading' ? <p className="mt-2 px-3.5 text-sm text-panel-soft">Adressen laden …</p> : null}
      {index.status === 'error' ? <p className="mt-2 px-3.5 text-sm text-panel-soft">Die Adressen konnten nicht geladen werden.</p> : null}
      {hits.length > 0 ? (
        <ul aria-label="Treffer" className="mt-1 max-h-[40svh] overflow-y-auto">
          {hits.map((hit) => (
            <li key={`${hit.street}-${hit.number}`}>
              <button
                type="button"
                className="min-h-11 w-full rounded-[10px] px-3.5 text-left hover:bg-panel-raise focus-visible:bg-panel-raise"
                onClick={() => {
                  setSelected(hit);
                  setQuery('');
                  onShow?.(hit);
                }}
              >
                {hit.street} {hit.number}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {index.status === 'ok' && query.trim().length >= 2 && hits.length === 0 ? (
        <p className="mt-2 px-3.5 text-sm text-panel-soft">Keine Adresse gefunden.</p>
      ) : null}

      {selected === null ? null : (
        <section id="haus" aria-label="Mein Haus" className="mt-3 border-t border-panel-line pt-3">
          <p className="font-bold">
            {selected.street} {selected.number}
            {isHome ? <span className="ml-2 text-sm font-normal text-panel-soft">(gemerkt)</span> : null}
          </p>
          <p className="text-sm">{height === null ? 'Höhe unbekannt' : `${HEIGHT.format(height)} m hoch`}</p>
          <p className="mt-1 text-xs text-panel-soft">Adresse: {selected.sources.map((source) => SOURCE[source]).join('; ')}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded-full bg-lime px-4 text-[15px] font-bold text-panel"
              onClick={() => {
                const next = isHome ? null : selected;
                saveHome(next);
                setHome(next);
              }}
            >
              {isHome ? 'Nicht mehr merken' : 'Als mein Haus merken'}
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border border-panel-line px-4 text-[15px] font-bold"
              onClick={() => setSelected(null)}
            >
              Schließen
            </button>
          </div>
          <p className="mt-2 text-xs text-panel-soft">Gemerkt wird nur in diesem Browser, nichts davon geht an uns.</p>
        </section>
      )}
    </div>
  );
}
