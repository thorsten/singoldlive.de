import { useEffect, useState } from 'react';
import type { Endpoint } from '../../engine/route/trip';
import { search, type Address, type AddressIndex } from '../../search/addressIndex';
import { loadPlaces, PLACE_KINDS, searchPlaces, type Place } from '../../search/places';
import { addresses } from './chosen';

export type Hit = { kind: 'address'; address: Address } | { kind: 'place'; place: Place };

/** Adressen und Orte zu einer Eingabe; lädt die Dateien beim ersten Aufruf von load() */
export function useSearch(): { load: () => void; hits: (query: string) => Hit[]; status: 'idle' | 'loading' | 'error' | 'ok' } {
  const [index, setIndex] = useState<AddressIndex | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'ok'>('idle');
  const load = () => {
    if (status !== 'idle') {
      return;
    }
    setStatus('loading');
    void loadPlaces().then(setPlaces);
    addresses()
      .then((loaded) => {
        setIndex(loaded);
        setStatus('ok');
      })
      .catch(() => setStatus('error'));
  };
  const hits = (query: string): Hit[] =>
    index === null || query.trim().length < 2
      ? []
      : [...search(index, query, 6).map((address): Hit => ({ kind: 'address', address })), ...searchPlaces(places, query, 3).map((place): Hit => ({ kind: 'place', place }))];
  return { load, hits, status };
}

export function hitLabel(hit: Hit): string {
  return hit.kind === 'address' ? `${hit.address.street} ${hit.address.number}` : hit.place.name;
}

export function hitEndpoint(hit: Hit): Endpoint {
  return hit.kind === 'address' ? { label: hitLabel(hit), x: hit.address.x, z: hit.address.z } : { label: hit.place.name, x: hit.place.x, z: hit.place.z };
}

/** Liste der Treffer unter einem Suchfeld */
export function HitList({ hits, onChoose, label }: { hits: Hit[]; onChoose: (hit: Hit) => void; label: string }) {
  if (hits.length === 0) {
    return null;
  }
  return (
    <ul aria-label={label} className="mt-1 max-h-[40svh] overflow-y-auto">
      {hits.map((hit) => (
        <li key={hit.kind === 'address' ? `a-${hitLabel(hit)}` : `p-${hit.place.kind}-${hit.place.name}-${hit.place.x}`}>
          <button
            type="button"
            className="min-h-11 w-full rounded-[10px] px-3.5 text-left hover:bg-panel-raise focus-visible:bg-panel-raise"
            onClick={() => onChoose(hit)}
          >
            {hitLabel(hit)}
            {hit.kind === 'place' ? <span className="text-sm text-panel-soft"> ({PLACE_KINDS[hit.place.kind] ?? 'Ort'})</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Feld „Von“ oder „Nach“ bei „Anderer Weg“: zeigt den gewählten Punkt, tippen sucht Adressen und Orte. Wer das Feld
 * antippt, macht es zum aktiven: Ein Klick auf ein Haus in der Stadt füllt dann dieses Feld.
 */
export function EndpointField({
  label,
  placeholder,
  value,
  active,
  onActive,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: Endpoint | null;
  active: boolean;
  onActive: () => void;
  onChange: (end: Endpoint) => void;
}) {
  const [text, setText] = useState(value?.label ?? '');
  const finder = useSearch();
  useEffect(() => setText(value?.label ?? ''), [value]);
  const hits = text === (value?.label ?? '') ? [] : finder.hits(text);
  return (
    <div>
      <input
        type="search"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        data-active={active}
        onFocus={(event) => {
          onActive();
          finder.load();
          // Am Telefon schiebt die Tastatur das Blatt hoch: das Feld im Blick halten
          event.currentTarget.scrollIntoView?.({ block: 'nearest' });
        }}
        onChange={(event) => setText(event.target.value)}
        className="h-11 w-full rounded-[10px] border border-panel-line bg-panel-field px-3 text-panel-ink placeholder:text-panel-soft data-[active=true]:border-2 data-[active=true]:border-lime data-[active=true]:px-[11px]"
      />
      <HitList
        hits={hits}
        label={`Treffer für ${label}`}
        onChoose={(hit) => {
          const end = hitEndpoint(hit);
          setText(end.label);
          onChange(end);
        }}
      />
    </div>
  );
}
