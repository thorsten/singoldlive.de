import { useEffect, useState, type ReactNode } from 'react';
import { Logo } from './Logo';

const CLOCK = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });

/** Uhrzeit in Schwabmünchen, jede Minute neu */
export function useClock(): string {
  const [now, setNow] = useState(() => CLOCK.format(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(CLOCK.format(new Date())), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Kopf der Startseite (docs/DESIGN.md, Hauskarte). Desktop: Zeichen, Suchfeld und Uhrzeit in einer Zeile, darunter die
 * Überschrift; mit offener Karte (compact) steht dort die kurze Form in einer Zeile. Telefon: eine Leiste mit Zeichen,
 * kurzer Überschrift (höchstens zwei Zeilen), Lupe (action) und Menü. Es bleibt ein h1; beide Texte kommen vom Server,
 * der Browser kürzt nichts. Unter der Überschrift liegt ein Knopf in derselben Zelle: Ein Tipp auf sie öffnet „Gerade
 * passiert“ (onEvents). Der Knopf hat einen eigenen Namen, die Überschrift bleibt reiner Text. Das gleiche Markup schreibt der Server ins erste HTML (templates/_live_hero.html.twig,
 * frontend/e2e/server.mjs).
 */
export function HeadCard({
  headline,
  short = headline,
  compact = false,
  onHome,
  onEvents,
  eventsOpen = false,
  action,
  menu,
  search,
}: {
  headline: string;
  short?: string;
  compact?: boolean;
  onHome?: () => void;
  /** Tipp auf die Überschrift: „Gerade passiert“ auf und zu */
  onEvents?: () => void;
  eventsOpen?: boolean;
  action?: ReactNode;
  menu?: ReactNode;
  /** Suchfeld und Treffer; setzen sich selbst ins Raster (SearchField) */
  search?: ReactNode;
}) {
  const clock = useClock();
  return (
    <section
      aria-labelledby="schlagzeile"
      data-block=""
      className="z-10 rounded-[14px] bg-panel text-panel-ink group-data-[pure=true]:hidden max-sm:absolute max-sm:inset-x-2 max-sm:top-2 max-sm:py-1 max-sm:pl-1 max-sm:pr-1 sm:px-4 sm:pb-3.5 sm:pt-3"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 sm:gap-x-2.5">
        <button type="button" onClick={onHome} aria-label="SingoldLive: ganze Stadt zeigen" className="col-start-1 row-start-1 grid size-11 place-items-center sm:-ml-2">
          <Logo size={28} />
        </button>
        {onEvents === undefined ? null : (
          <button
            type="button"
            onClick={onEvents}
            aria-expanded={eventsOpen}
            aria-label="Gerade passiert zeigen"
            title="Gerade passiert zeigen"
            className={`col-start-2 row-start-1 -mx-1 self-stretch rounded-lg hover:bg-panel-raise sm:col-span-3 sm:col-start-1 sm:row-start-2 ${compact ? 'sm:mt-2' : 'sm:mb-1 sm:mt-3'}`}
          />
        )}
        <h1
          id="schlagzeile"
          aria-live="polite"
          className={`pointer-events-none relative col-start-2 row-start-1 text-balance font-display font-semibold max-sm:line-clamp-2 max-sm:text-[15px] max-sm:leading-[1.3] sm:col-span-3 sm:col-start-1 sm:row-start-2 ${compact ? 'sm:mt-2 sm:font-sans sm:text-[15px] sm:font-normal sm:text-panel-soft' : 'sm:mb-1 sm:mt-3 sm:text-2xl sm:leading-tight'}`}
        >
          {short === headline ? (
            headline
          ) : (
            <>
              <span className={compact ? 'hidden' : 'max-sm:hidden'}>{headline}</span>
              <span className={compact ? '' : 'sm:hidden'}>{short}</span>
            </>
          )}
        </h1>
        <span className="col-start-3 row-start-1 flex items-center">
          {action}
          <span className="font-display text-lg font-semibold tabular-nums max-sm:hidden">{clock}</span>
          {menu}
        </span>
        {search}
      </div>
    </section>
  );
}
