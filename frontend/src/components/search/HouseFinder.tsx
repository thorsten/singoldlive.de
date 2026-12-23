import { useEffect, useRef, useState } from 'react';
import { loadAddresses, search, type Address, type AddressIndex } from '../../search/addressIndex';
import type { Endpoint } from '../../engine/route/trip';
import type { HomeRoof } from '../../engine/solar';
import { loadPlaces, PLACE_KINDS, searchPlaces, type Place } from '../../search/places';
import { RouteButtons } from '../route/RouteButtons';
import { buildingHeight, loadHome, loadHomeSettings, NO_SETTINGS, saveHome, saveHomeSettings, type HomeSettings } from '../../search/house';

const HEIGHT = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SOURCE: Record<'lod2' | 'osm', string> = {
  lod2: 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (CC BY 4.0)',
  osm: '© OpenStreetMap-Mitwirkende (ODbL)',
};

const SIDES: Record<HomeSettings['solar'], string> = { 0: 'keine', 1: 'Sonnenseite', 2: 'andere Seite', 3: 'beide Seiten' };

/**
 * Dach von „Mein Haus“ selbst einstellen: eigene Module (nicht auf Dächern mit einer Anlage aus /api/plants) und der
 * First eines geschätzten Dachs. Beides ist nur gezeichnet und liegt nur im localStorage.
 */
function RoofSettings({
  roof,
  settings,
  onChange,
  textClass,
}: {
  roof: HomeRoof;
  settings: HomeSettings;
  onChange: (settings: HomeSettings) => void;
  textClass: string;
}) {
  const sides = ([0, 1, 2, 3] as const).filter((side) => side < 2 || roof.sides > 1);
  const solar = !roof.registered && roof.sides > 0;
  if (!solar && !roof.turnable && !roof.registered) {
    return null;
  }
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
      {roof.registered ? <p className="w-full">Auf diesem Dach liegt schon eine Anlage, die Singoldstrom einzeln ausweist.</p> : null}
      {solar ? (
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-panel-line px-4">
          Eigene Solarmodule
          <select
            // Gespeichert „beide Seiten“, das Dach hat aber nur eine: Die Stadt zeichnet dann die Sonnenseite
            value={roof.sides > 1 ? settings.solar : settings.solar & 1}
            onChange={(event) => onChange({ ...settings, solar: Number(event.target.value) as HomeSettings['solar'] })}
            className="min-h-11 bg-transparent font-bold text-panel-ink"
          >
            {sides.map((side) => (
              <option key={side} value={side} className="text-panel">
                {SIDES[side]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {roof.turnable ? (
        <button
          type="button"
          aria-pressed={settings.roofTurned}
          className="min-h-11 rounded-full border border-panel-line px-4 font-bold aria-pressed:border-lime"
          onClick={() => onChange({ ...settings, roofTurned: !settings.roofTurned })}
        >
          {settings.roofTurned ? 'Dach gedreht' : 'Dach drehen'}
        </button>
      ) : null}
      {solar || roof.turnable ? (
        <p className={`w-full text-xs text-panel-soft ${textClass}`}>
          {[solar ? 'Eigene Module sind nur gezeichnet und zählen in keinem Wert mit.' : null, roof.turnable ? 'Das Dach dieses Hauses ist geschätzt, nicht vermessen.' : null]
            .filter((text) => text !== null)
            .join(' ')}
        </p>
      ) : null}
    </div>
  );
}

type IndexState = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ok'; index: AddressIndex };

/**
 * Adresse suchen und als „Mein Haus“ merken (docs/PLAN.md Phase 6). Die Adressdateien laden erst beim ersten Tippen,
 * das gemerkte Haus liegt nur im localStorage. Mit onShow fliegt die Stadt hin. roof meldet die 3D-Stadt, sobald das
 * gemerkte Haus geladen ist: Dann lassen sich eigene Module setzen und ein geschätztes Dach drehen (Plan 5.3).
 * Auf dem Telefon steht das Suchfeld nur mit open (die Lupe der Startseite); ab sm steht es immer.
 * Auf dem Telefon stehen vom Haus nur Adresse und Bedienung, damit die Stadt zu sehen bleibt; Höhe, Quelle und Hinweise
 * klappt „Details“ auf. Ab sm steht alles.
 */
export function HouseFinder({
  onShow,
  onChosen,
  roof = null,
  open = true,
  onRoute,
  onPlace,
  folded = false,
}: {
  /** Am Telefon das gewählte Haus zuklappen (die Routenplanung steht darüber), damit die Stadt zu sehen bleibt */
  folded?: boolean;
  onShow?: (address: Address) => void;
  /** „Von hier“, „Hierher“, „Zum Bahnhof“ am gewählten Haus */
  onRoute?: (kind: 'from' | 'to' | 'station', end: Endpoint) => void;
  /** Ein Ort aus places-osm.json ist als Ziel gewählt */
  onPlace?: (place: Place) => void;
  /** Ein Treffer ist gewählt: Auf dem Telefon klappt die Seite das Suchfeld wieder zu */
  onChosen?: () => void;
  roof?: HomeRoof | null;
  open?: boolean;
} = {}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<IndexState>({ status: 'idle' });
  const [selected, setSelected] = useState<Address | null>(() => loadHome());
  const [home, setHome] = useState<Address | null>(() => loadHome());
  const [height, setHeight] = useState<{ height: number; estimated: boolean } | null>(null);
  const [settings, setSettings] = useState<HomeSettings>(() => loadHomeSettings());
  const [details, setDetails] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const started = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(open);

  // Aufgeklappt mit der Lupe: gleich tippen können
  useEffect(() => {
    if (open && !wasOpen.current) {
      field.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  const ensureIndex = () => {
    if (started.current) {
      return;
    }
    started.current = true;
    setIndex({ status: 'loading' });
    if (onPlace !== undefined) {
      void loadPlaces().then(setPlaces);
    }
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
  const placeHits = onPlace === undefined ? [] : searchPlaces(places, query);
  // Unter sm ausgeblendet, bis „Details“ aufklappt
  const textClass = details ? '' : 'max-sm:hidden';
  const isHome = selected !== null && home !== null && selected.street === home.street && selected.number === home.number;

  return (
    <div>
      <input
        ref={field}
        id="adresse"
        type="search"
        autoComplete="off"
        aria-label="Adresse suchen"
        placeholder={onPlace === undefined ? 'Straße und Hausnummer suchen' : 'Adresse oder Ort suchen'}
        value={query}
        onFocus={ensureIndex}
        onChange={(event) => {
          ensureIndex();
          setQuery(event.target.value);
        }}
        className={`mt-2.5 min-h-11 w-full rounded-full border border-panel-line bg-panel-field px-3.5 text-panel-ink placeholder:text-panel-soft focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-lime ${open ? '' : 'max-sm:hidden'}`}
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
                  onChosen?.();
                  onShow?.(hit);
                }}
              >
                {hit.street} {hit.number}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {placeHits.length > 0 ? (
        <ul aria-label="Orte als Ziel" className="mt-1">
          {placeHits.map((place) => (
            <li key={`${place.kind}-${place.name}-${place.x}`}>
              <button
                type="button"
                className="min-h-11 w-full rounded-[10px] px-3.5 text-left hover:bg-panel-raise focus-visible:bg-panel-raise"
                onClick={() => {
                  setQuery('');
                  onChosen?.();
                  onPlace?.(place);
                }}
              >
                Ziel: {place.name} <span className="text-sm text-panel-soft">({PLACE_KINDS[place.kind] ?? 'Ort'})</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {index.status === 'ok' && query.trim().length >= 2 && hits.length === 0 && placeHits.length === 0 ? (
        <p className="mt-2 px-3.5 text-sm text-panel-soft">Keine Adresse gefunden.</p>
      ) : null}

      {selected === null ? null : (
        <section id="haus" aria-label="Mein Haus" className={`mt-3 border-t border-panel-line pt-3 ${folded ? 'max-sm:hidden' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">
              {selected.street} {selected.number}
              {isHome ? <span className="ml-2 text-sm font-normal text-panel-soft">(gemerkt)</span> : null}
            </p>
            <button
              type="button"
              aria-expanded={details}
              className="-my-2 min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-lime underline-offset-2 hover:underline sm:hidden"
              onClick={() => setDetails(!details)}
            >
              Details
            </button>
          </div>
          <p className={`text-sm ${textClass}`}>{height === null ? 'Höhe unbekannt' : height.estimated ? `etwa ${HEIGHT.format(height.height)} m hoch (geschätzt)` : `${HEIGHT.format(height.height)} m hoch`}</p>
          <p className={`mt-1 text-xs text-panel-soft ${textClass}`}>Adresse: {selected.sources.map((source) => SOURCE[source]).join('; ')}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              // Am Telefon steht nur „Merken“, damit die Knöpfe in eine Zeile passen
              aria-label={isHome ? undefined : 'Als mein Haus merken'}
              className="min-h-11 rounded-full bg-lime px-3 text-[15px] font-bold text-panel sm:px-4"
              onClick={() => {
                // Nur die Adresse: Einstellungen eines früher gemerkten Hauses wandern nicht mit
                const { street, number, x, z, buildings, sources } = selected;
                const next = isHome ? null : { street, number, x, z, buildings, sources };
                saveHome(next);
                setHome(next);
                setSettings(NO_SETTINGS);
              }}
            >
              {isHome ? (
                'Nicht mehr merken'
              ) : (
                <>
                  <span className="sm:hidden">Merken</span>
                  <span className="max-sm:hidden">Als mein Haus merken</span>
                </>
              )}
            </button>
            {onShow === undefined ? null : (
              <button type="button" className="min-h-11 rounded-full border border-panel-line px-3 text-[15px] font-bold sm:px-4" onClick={() => onShow(selected)}>
                Zeigen
              </button>
            )}
            <button
              type="button"
              className="min-h-11 rounded-full border border-panel-line px-3 text-[15px] font-bold sm:px-4"
              onClick={() => setSelected(null)}
            >
              Schließen
            </button>
          </div>
          {onRoute === undefined ? null : <RouteButtons end={{ label: `${selected.street} ${selected.number}`, x: selected.x, z: selected.z }} onRoute={onRoute} className={textClass} />}
          {isHome && roof !== null ? (
            <RoofSettings
              roof={roof}
              settings={settings}
              textClass={textClass}
              onChange={(next) => {
                saveHomeSettings(next);
                setSettings(next);
              }}
            />
          ) : null}
          <p className={`mt-2 text-xs text-panel-soft ${textClass}`}>Gemerkt wird nur in diesem Browser, nichts davon geht an uns.</p>
        </section>
      )}
    </div>
  );
}
