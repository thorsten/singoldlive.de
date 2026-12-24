import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { Endpoint } from '../../engine/route/trip';
import { search, type Address, type AddressIndex } from '../../search/addressIndex';
import { loadPlaces, PLACE_KINDS, searchPlaces, type Place } from '../../search/places';
import type { PoiHit } from '../../places/search';
import { addresses } from './chosen';

export type Hit = { kind: 'address'; address: Address } | { kind: 'place'; place: Place } | { kind: 'poi'; poi: PoiHit };

type PoiFinder = Awaited<ReturnType<typeof import('../../places/search').poiFinder>>;

/**
 * Adressen und Orte zu einer Eingabe; lädt die Dateien beim ersten Aufruf von load(). Die Orte mit Öffnungszeiten
 * (pois-osm.json) und ihre Rechnung kommen als eigenes Paket, damit die Startseite ohne Suche nichts davon lädt.
 */
export function useSearch(): { load: () => void; hits: (query: string) => Hit[]; status: 'idle' | 'loading' | 'error' | 'ok' } {
  const [index, setIndex] = useState<AddressIndex | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [pois, setPois] = useState<PoiFinder | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'ok'>('idle');
  const load = () => {
    if (status !== 'idle') {
      return;
    }
    setStatus('loading');
    void loadPlaces().then(setPlaces);
    import('../../places/search')
      .then(({ poiFinder }) => poiFinder())
      .then(setPois)
      .catch(() => undefined);
    addresses()
      .then((loaded) => {
        setIndex(loaded);
        setStatus('ok');
      })
      .catch(() => setStatus('error'));
  };
  const hits = (query: string): Hit[] => {
    if (index === null || query.trim().length < 2) {
      return [];
    }
    const found = pois?.find(query, new Date(), MAX_PLACES) ?? [];
    const named = new Set(found.map((poi) => poi.name));
    return [
      ...search(index, query, MAX_ADDRESSES).map((address): Hit => ({ kind: 'address', address })),
      ...found.map((poi): Hit => ({ kind: 'poi', poi })),
      // Ein Supermarkt mit Zeiten ersetzt seinen Eintrag aus places-osm.json: ein Ort, ein Treffer
      ...searchPlaces(places, query, MAX_PLACES)
        .filter((place) => !(place.kind === 'supermarket' && named.has(place.name)))
        .map((place): Hit => ({ kind: 'place', place })),
    ];
  };
  return { load, hits, status };
}

export function hitLabel(hit: Hit): string {
  return hit.kind === 'address' ? `${hit.address.street} ${hit.address.number}` : hit.kind === 'poi' ? hit.poi.name : hit.place.name;
}

export function hitEndpoint(hit: Hit): Endpoint {
  const at = hit.kind === 'address' ? hit.address : hit.kind === 'poi' ? hit.poi : hit.place;
  return { label: hitLabel(hit), x: at.x, z: at.z };
}

/** So viele Adressen und Orte zeigt eine Suche höchstens; die Liste rollt (eine lange Straße hat über 100 Nummern) */
export const MAX_ADDRESSES = 80;
export const MAX_PLACES = 6;

/**
 * Tastatur für Suchfeld und Treffer (ARIA-Muster Combobox mit Listbox): Pfeil runter und hoch wählen einen Treffer,
 * Pos1 und Ende springen, Eingabe übernimmt ihn (ohne Auswahl den ersten), Escape leert die Liste. Der Fokus bleibt im
 * Feld; aria-activedescendant zeigt Screenreadern den gewählten Treffer.
 */
export function useHitKeys(id: string, hits: Hit[], onChoose: (hit: Hit) => void, onEscape: () => void) {
  const [active, setActive] = useState(-1);
  const key = hits.map(hitLabel).join('|');
  useEffect(() => setActive(-1), [key]);
  useEffect(() => {
    if (active >= 0) {
      document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [active, id]);
  const open = hits.length > 0;
  return {
    active,
    input: {
      role: 'combobox' as const,
      'aria-expanded': open,
      'aria-controls': `${id}-list`,
      'aria-autocomplete': 'list' as const,
      ...(open && active >= 0 ? { 'aria-activedescendant': `${id}-${active}` } : {}),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        const last = hits.length - 1;
        if (event.key === 'ArrowDown' && open) {
          event.preventDefault();
          setActive((value) => (value >= last ? 0 : value + 1));
        } else if (event.key === 'ArrowUp' && open) {
          event.preventDefault();
          setActive((value) => (value <= 0 ? last : value - 1));
        } else if ((event.key === 'Home' || event.key === 'End') && open && active >= 0) {
          event.preventDefault();
          setActive(event.key === 'Home' ? 0 : last);
        } else if (event.key === 'Enter' && open) {
          event.preventDefault();
          const hit = hits[active >= 0 ? active : 0];
          if (hit !== undefined) {
            onChoose(hit);
          }
        } else if (event.key === 'Escape' && open) {
          // Nur die Liste schließen, nicht die Karte (StageCard achtet auf defaultPrevented)
          event.preventDefault();
          onEscape();
        }
      },
    },
  };
}

/** Liste der Treffer unter einem Suchfeld (Listbox); id wie bei useHitKeys */
export function HitList({ id, hits, active, onChoose, label }: { id: string; hits: Hit[]; active: number; onChoose: (hit: Hit) => void; label: string }) {
  if (hits.length === 0) {
    return null;
  }
  return (
    <ul id={`${id}-list`} role="listbox" aria-label={label} tabIndex={-1} className="mt-1 max-h-[40svh] overflow-y-auto overscroll-contain">
      {hits.map((hit, k) => (
        <li
          key={hit.kind === 'address' ? `a-${hitLabel(hit)}` : hit.kind === 'poi' ? `o-${hit.poi.id}` : `p-${hit.place.kind}-${hit.place.name}-${hit.place.x}`}
          id={`${id}-${k}`}
          role="option"
          aria-selected={k === active}
          className="flex min-h-11 cursor-pointer items-center rounded-[10px] px-3.5 hover:bg-panel-raise aria-selected:bg-panel-raise aria-selected:outline aria-selected:outline-2 aria-selected:outline-lime"
          // Der Fokus bleibt im Feld: mousedown nicht weitergeben, sonst verliert das Feld ihn vor dem Klick
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChoose(hit)}
        >
          <span>
            {hitLabel(hit)}
            {hit.kind === 'place' ? <span className="text-sm text-panel-soft"> ({PLACE_KINDS[hit.place.kind] ?? 'Ort'})</span> : null}
            {hit.kind === 'poi' ? <span className="text-sm text-panel-soft"> ({hit.poi.detail})</span> : null}
          </span>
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
  const id = useId();
  const choose = (hit: Hit) => {
    const end = hitEndpoint(hit);
    setText(end.label);
    onChange(end);
  };
  const keys = useHitKeys(id, hits, choose, () => setText(value?.label ?? ''));
  return (
    <div>
      <input
        type="search"
        autoComplete="off"
        {...keys.input}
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
      <HitList id={id} hits={hits} active={keys.active} label={`Treffer für ${label}`} onChoose={choose} />
    </div>
  );
}
