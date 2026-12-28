import { useId, type ComponentProps, type ReactNode, type Ref } from 'react';
import type { HomeRoof } from '../../engine/solar';
import type { HomeSettings } from '../../search/house';
import { SourceText } from '../stage/SourceLine';
import { heightLine, houseEndpoint, houseTitle, osmAddress, type ChosenHouse, type HouseView } from './chosen';
import { minutes, RouteView, stationWalk, useNetwork } from './RouteView';
import { BackIcon, StageCard } from './StageCard';
import { ReportLink } from '../../report/ReportLink';

const POWER = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const MONTH = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const OUTLINE = 'flex min-h-12 items-center justify-center gap-2 rounded-xl border border-panel-line font-bold hover:bg-panel-raise';

/** Seiten für eigene Module, wie im Entwurf; „Andere Seite“ und „Beide Seiten“ nur bei zwei sonnigen Dachseiten */
export const SIDES: Record<HomeSettings['solar'], string> = { 0: 'Keine', 1: 'Sonnenseite', 2: 'Andere Seite', 3: 'Beide Seiten' };

/** Lassen sich am Dach eigene Module setzen oder der First drehen? Nur beim gemerkten Haus mit bekanntem Dach */
export function roofAdjustable(roof: HomeRoof | null): boolean {
  return roof !== null && ((!roof.registered && roof.sides > 0) || roof.turnable);
}

const VIEW_TITLES: Record<Exclude<HouseView, 'start'>, string> = { station: 'Zum Bahnhof', route: 'Anderer Weg', solar: 'Eigene Solarmodule' };

function Star({ on }: { on: boolean }) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z" />
    </svg>
  );
}

/** Rückweg am Desktop: Pfeil und Name der Ansicht über dem Inhalt (am Telefon steht der Pfeil im Kopf) */
function ViewHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <button type="button" className="flex min-h-11 items-center gap-2 font-bold text-lime max-sm:hidden" onClick={onBack}>
      <BackIcon size={18} />
      {title}
    </button>
  );
}

/**
 * Eine Karte für ein Haus, egal ob gesucht, angeklickt oder über „Mein Haus“ geöffnet (docs/DESIGN.md, Hauskarte).
 * Ansichten: Start, Zum Bahnhof, Anderer Weg, Solarmodule. Zurück führt zur Startansicht, × schließt, Escape geht eine
 * Stufe zurück. Die Gehzeit im Hauptknopf rechnet erst die offene Karte, das Wegenetz lädt erst dann.
 */
export function HouseCard({
  house,
  view,
  home,
  roof,
  settings,
  onView,
  onClose,
  onStar,
  onFly,
  onSettings,
  onSun,
  route,
  cardRef,
}: {
  house: ChosenHouse;
  view: HouseView;
  /** Das gewählte Haus ist das gemerkte */
  home: boolean;
  /** Dach des gemerkten Hauses, sobald die Stadt es geladen hat */
  roof: HomeRoof | null;
  settings: HomeSettings;
  onView: (view: HouseView) => void;
  onClose: () => void;
  onStar: () => void;
  onFly: () => void;
  onSettings: (settings: HomeSettings) => void;
  /** „Wann habe ich Sonne?“ öffnen; ohne: kein Knopf (Stadt ohne 3D) */
  onSun?: (() => void) | undefined;
  /** Alles für „Zum Bahnhof“ und „Anderer Weg“ */
  route: Omit<ComponentProps<typeof RouteView>, 'free'> & { free: NonNullable<ComponentProps<typeof RouteView>['free']> };
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const graph = useNetwork();
  const walk = stationWalk(graph, houseEndpoint(house));
  const title = houseTitle(house);
  const solar = home && roofAdjustable(roof);
  const back = () => onView('start');
  const columns = 1 + (solar ? 1 : 0) + (onSun === undefined ? 0 : 1);
  const canStar = house.addresses !== null && house.addresses.length > 0;
  const starNote = useId();

  let body: ReactNode;
  if (view === 'station' || view === 'route') {
    body = (
      <div className="mt-3 border-t border-panel-line pt-1.5 max-sm:mt-2 max-sm:border-0 max-sm:pt-0">
        <ViewHead title={VIEW_TITLES[view]} onBack={back} />
        <RouteView {...route} free={view === 'route' ? route.free : null} />
      </div>
    );
  } else if (view === 'solar' && roof !== null) {
    const sides = ([0, 1, 2, 3] as const).filter((side) => side < 2 || roof.sides > 1);
    // Gespeichert „beide Seiten“, das Dach hat aber nur eine: Die Stadt zeichnet dann die Sonnenseite
    const current = roof.sides > 1 ? settings.solar : settings.solar & 1;
    body = (
      <div className="mt-3 border-t border-panel-line pt-1.5 max-sm:mt-2.5 max-sm:border-0 max-sm:pt-0">
        <ViewHead title="Eigene Solarmodule" onBack={back} />
        {!roof.registered && roof.sides > 0 ? (
          <div role="group" aria-label="Seite des Dachs" className="grid grid-cols-2 gap-2">
            {sides.map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={current === side}
                className="min-h-12 rounded-xl border border-panel-line font-bold aria-pressed:border-lime aria-pressed:bg-lime aria-pressed:text-panel"
                onClick={() => onSettings({ ...settings, solar: side })}
              >
                {SIDES[side]}
              </button>
            ))}
          </div>
        ) : null}
        {roof.turnable ? (
          <button
            type="button"
            aria-pressed={settings.roofTurned}
            className="mt-2 min-h-12 w-full rounded-xl border border-panel-line font-bold aria-pressed:border-lime"
            onClick={() => onSettings({ ...settings, roofTurned: !settings.roofTurned })}
          >
            {settings.roofTurned ? 'Dach gedreht' : 'Dach drehen'}
          </button>
        ) : null}
        <p className="mt-2.5 text-sm text-panel-soft max-sm:hidden">
          Nur gezeichnet. Zählt in keinem Wert mit.{roof.turnable ? ' Das Dach ist geschätzt, nicht vermessen.' : ''}
        </p>
      </div>
    );
  } else {
    body = (
      <>
        {house.plants.length === 0 ? null : (
          <div className="mt-2 text-sm">
            <ul aria-label="Solaranlagen auf diesem Dach">
              {house.plants.map((plant) => (
                <li key={plant.id}>
                  <span className="font-bold">{plant.name ?? 'Solaranlage'}</span>: {POWER.format(plant.kw)} kW Solar
                  {plant.commissioned === null ? '' : `, in Betrieb seit ${MONTH.format(new Date(`${plant.commissioned}-01T00:00:00Z`))}`}
                </li>
              ))}
            </ul>
            <p className="text-xs text-panel-soft">Quelle: Marktstammdatenregister. Lage und Zahl der Module sind gezeichnet.</p>
          </div>
        )}
        <div className="mt-3 flex flex-col gap-2 max-sm:mt-2.5">
          <button
            type="button"
            className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl bg-lime px-4 font-bold text-panel disabled:opacity-60"
            disabled={houseEndpoint(house) === null}
            onClick={() => onView('station')}
          >
            <span>Zum Bahnhof</span>{' '}
            {walk === null ? null : <span className="font-semibold">{minutes(walk)} zu Fuß</span>}
          </button>
          {/* Eine Zeile, damit die Karte nicht höher wird (Grenzen in docs/DESIGN.md): zwei oder drei Knöpfe teilen sie
              sich; zu dritt ohne Zeichen und in kleinerer Schrift, „Wann habe ich Sonne?“ bricht in zwei Zeilen um */}
          <div className={columns === 3 ? 'grid grid-cols-3 gap-2 text-sm' : columns === 2 ? 'grid grid-cols-2 gap-2' : 'grid'}>
            <button type="button" className={OUTLINE} disabled={houseEndpoint(house) === null} onClick={() => onView('route')}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={columns === 3 ? 'hidden' : 'max-sm:hidden'}>
                <circle cx="6" cy="19" r="2.5" />
                <circle cx="18" cy="5" r="2.5" />
                <path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" />
              </svg>
              Anderer Weg
            </button>
            {solar ? (
              <button type="button" className={OUTLINE} onClick={() => onView('solar')}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={columns === 3 ? 'hidden' : 'max-sm:hidden'}>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
                </svg>
                Solarmodule
              </button>
            ) : null}
            {onSun === undefined ? null : (
              <button type="button" className={`${OUTLINE} px-1.5 text-center leading-[1.15]`} onClick={onSun}>
                Wann habe ich Sonne?
              </button>
            )}
          </div>
        </div>
      </>
    );
  }

  const phoneTitle = view === 'start' ? null : VIEW_TITLES[view];
  const sub = heightLine(house, home);
  return (
    <StageCard
      cardRef={cardRef}
      label="Gewähltes Haus"
      closeLabel="Haus schließen"
      onClose={onClose}
      onEscape={view === 'start' ? onClose : back}
      onBack={view === 'start' ? null : back}
      title={
        <>
          <button type="button" className={`max-w-full truncate text-left underline-offset-4 hover:underline ${phoneTitle === null ? '' : 'max-sm:hidden'}`} title="Zum Haus fliegen" onClick={onFly}>
            {title}
          </button>
          {phoneTitle === null ? null : <span className="sm:hidden">{phoneTitle}</span>}
        </>
      }
      subtitle={
        <>
          {/* Rechts unter dem Stern der Hinweis zum Merken (bis 26.12.2026 im Menü; vollständig unter /datenschutz).
              Die Zeile bleibt eine Zeile, damit die Karte nicht höher wird (e2e/house-card.spec.ts): Passt der Hinweis
              nicht neben die Höhe, bricht er um und liegt unter dem Rand; vorgelesen wird er am Stern immer. */}
          <span className={`flex h-[1lh] flex-wrap justify-between gap-x-3 overflow-hidden ${phoneTitle === null ? '' : 'max-sm:hidden'}`}>
            <span>{sub ?? ' '}</span>
            {canStar ? (
              <span id={starNote} data-star-note="" className="text-[12px] sm:text-[13px]">
                ☆ nur in diesem Browser
              </span>
            ) : null}
          </span>
          {phoneTitle === null ? null : <span className="sm:hidden">{view === 'solar' ? 'Nur gezeichnet, zählt nirgends mit' : `ab ${title}`}</span>}
        </>
      }
      actions={
        <>
          {canStar ? (
          <button
            type="button"
            aria-pressed={home}
            aria-label="Als mein Haus merken"
            aria-describedby={starNote}
            title={home ? 'Nicht mehr merken' : 'Als mein Haus merken'}
            className={`grid size-11 shrink-0 place-items-center rounded-full text-lime hover:bg-panel-raise ${view === 'start' ? '' : 'max-sm:hidden'}`}
            onClick={onStar}
          >
            <Star on={home} />
          </button>
        ) : null}
          {/* Nach dem Stern; ohne Adresse: Die geht nur mit, wenn im Formular ihr eigener Schalter an ist */}
          <ReportLink about="Haus" icon className={view === 'start' ? '' : 'max-sm:hidden'} />
        </>
      }
      footer={<SourceText osmAddress={osmAddress(house)} />}
    >
      {body}
    </StageCard>
  );
}
