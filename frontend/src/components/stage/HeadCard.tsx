import { useEffect, useState, type ReactNode } from 'react';
import { Brand } from './Brand';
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
 * Tafel oben links wie in der Vorlage: Zeichen, Uhrzeit (davor action, die Lupe am Telefon; danach menu, das
 * Menü am Telefon), Überschrift, darunter Suche
 * und gewähltes Haus. Das gleiche
 * Markup schreibt der Server ins erste HTML (templates/_live_hero.html.twig, frontend/e2e/server.mjs).
 */
export function HeadCard({
  headline,
  onHome,
  action,
  menu,
  children,
}: {
  headline: string;
  onHome?: () => void;
  action?: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
}) {
  const clock = useClock();
  return (
    <section
      aria-labelledby="schlagzeile"
      className="absolute left-2.5 right-2.5 top-2.5 z-10 rounded-[14px] bg-panel px-3.5 pb-3 pt-2 text-panel-ink group-data-[pure=true]:hidden sm:left-4 sm:right-auto sm:top-4 sm:w-[400px] sm:px-[18px] sm:pb-4 sm:pt-3"
    >
      <div className="relative flex items-center justify-between gap-3">
        {onHome === undefined ? (
          <span className="flex min-h-11 items-center gap-2 font-display text-lg font-normal">
            <Logo />
            <Brand />
          </span>
        ) : (
          <button type="button" onClick={onHome} aria-label="SingoldLive: ganze Stadt zeigen" className="flex min-h-11 items-center gap-2 font-display text-lg font-normal">
            <Logo />
            <Brand />
          </button>
        )}
        <span className="flex items-center gap-1">
          {action}
          <span className="font-display text-lg font-semibold tabular-nums">{clock}</span>
          {menu}
        </span>
      </div>
      <h1 id="schlagzeile" aria-live="polite" className="mt-1 text-balance font-display text-xl font-semibold leading-tight sm:text-2xl">
        {headline}
      </h1>
      {children}
    </section>
  );
}
