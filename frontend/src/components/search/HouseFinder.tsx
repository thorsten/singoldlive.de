import { useEffect, useRef, useState } from 'react';
import { loadAddresses, search, type Address, type AddressIndex } from '../../search/addressIndex';
import { buildingHeight, loadHome, saveHome } from '../../search/house';
import { Section } from '../live/Section';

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
    <Section id="haus" title="Mein Haus">
      <label htmlFor="adresse" className="block text-sm text-muted">
        Adresse suchen
      </label>
      <input
        id="adresse"
        type="search"
        autoComplete="off"
        placeholder="z. B. Augsburger Str. 1"
        value={query}
        onFocus={ensureIndex}
        onChange={(event) => {
          ensureIndex();
          setQuery(event.target.value);
        }}
        className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-3"
      />
      {index.status === 'loading' ? <p className="mt-2 text-sm text-muted">Adressen laden …</p> : null}
      {index.status === 'error' ? <p className="mt-2 text-sm text-problem">Die Adressen konnten nicht geladen werden.</p> : null}
      {hits.length > 0 ? (
        <ul aria-label="Treffer" className="mt-2 divide-y divide-line">
          {hits.map((hit) => (
            <li key={`${hit.street}-${hit.number}`}>
              <button
                type="button"
                className="min-h-11 w-full text-left hover:underline"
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
        <p className="mt-2 text-sm text-muted">Keine Adresse gefunden.</p>
      ) : null}

      {selected === null ? null : (
        <div className="mt-4 rounded-xl bg-page p-4">
          <p className="font-bold">
            {selected.street} {selected.number}
            {isHome ? <span className="ml-2 text-sm font-normal text-muted">(gemerkt)</span> : null}
          </p>
          <p className="text-sm">{height === null ? 'Höhe unbekannt' : `${HEIGHT.format(height)} m hoch`}</p>
          <p className="mt-1 text-xs text-muted">Adresse: {selected.sources.map((source) => SOURCE[source]).join('; ')}</p>
          <button
            type="button"
            className="mt-3 min-h-11 rounded-full bg-hero px-4 text-white"
            onClick={() => {
              const next = isHome ? null : selected;
              saveHome(next);
              setHome(next);
            }}
          >
            {isHome ? 'Nicht mehr merken' : 'Als mein Haus merken'}
          </button>
          <p className="mt-2 text-xs text-muted">Gemerkt wird nur in diesem Browser, nichts davon geht an uns.</p>
        </div>
      )}
    </Section>
  );
}
