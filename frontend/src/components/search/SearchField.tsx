import { useEffect, useRef, useState } from 'react';
import type { Address } from '../../search/addressIndex';
import type { Place } from '../../search/places';
import type { PoiHit } from '../../places/search';
import { HitList, useHitKeys, useSearch, type Hit } from '../house/EndpointField';

/**
 * Suchfeld im Kopf: Adressen und Orte (docs/PLAN.md Phase 6). Die Dateien laden erst beim ersten Tippen. Eine Adresse
 * öffnet die Hauskarte, ein Ort mit Öffnungszeiten seine Karte, ein anderer Ort den Weg dorthin. Pfeiltasten wählen in der Liste, Eingabe übernimmt (useHitKeys). Am Telefon steht das Feld nur mit open (Lupe), ab sm immer.
 * Feld und Treffer setzen sich selbst in das Raster des Kopfs (HeadCard).
 */
export function SearchField({
  open = true,
  onAddress,
  onPlace,
  onPoi,
}: {
  open?: boolean;
  onAddress: (address: Address) => void;
  onPlace: (place: Place) => void;
  /** Ort mit Öffnungszeiten (pois-osm.json): Die Seite öffnet seine Karte */
  onPoi: (poi: PoiHit) => void;
}) {
  const [query, setQuery] = useState('');
  const finder = useSearch();
  const field = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(open);

  // Aufgeklappt mit der Lupe: gleich tippen können
  useEffect(() => {
    if (open && !wasOpen.current) {
      field.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  const hits = finder.hits(query);
  const typed = query.trim().length >= 2;
  const choose = (hit: Hit) => {
    setQuery('');
    if (hit.kind === 'address') {
      onAddress(hit.address);
    } else if (hit.kind === 'poi') {
      onPoi(hit.poi);
    } else {
      onPlace(hit.place);
    }
  };
  const keys = useHitKeys('treffer', hits, choose, () => setQuery(''));
  return (
    <>
      <input
        ref={field}
        id="adresse"
        type="search"
        autoComplete="off"
        {...keys.input}
        aria-label="Adresse oder Ort suchen"
        placeholder="Adresse oder Ort"
        value={query}
        onFocus={finder.load}
        onChange={(event) => {
          finder.load();
          setQuery(event.target.value);
        }}
        className={`h-11 min-w-0 rounded-full border border-panel-line bg-panel-field px-4 text-panel-ink placeholder:text-panel-soft max-sm:col-span-3 max-sm:row-start-2 max-sm:mx-2 max-sm:mb-2 max-sm:mt-1 sm:col-start-2 sm:row-start-1 ${open ? '' : 'max-sm:hidden'}`}
      />
      {typed || finder.status === 'loading' || finder.status === 'error' ? (
        <div className="col-span-3 row-start-3 max-sm:px-2">
          {finder.status === 'loading' ? <p className="mt-2 px-3.5 text-sm text-panel-soft">Adressen laden …</p> : null}
          {finder.status === 'error' ? <p className="mt-2 px-3.5 text-sm text-panel-soft">Die Adressen konnten nicht geladen werden.</p> : null}
          <HitList id="treffer" hits={hits} active={keys.active} label="Treffer" onChoose={choose} />
          {finder.status === 'ok' && typed && hits.length === 0 ? <p className="mt-2 px-3.5 text-sm text-panel-soft">Keine Adresse gefunden.</p> : null}
        </div>
      ) : null}
    </>
  );
}
