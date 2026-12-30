import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LiveResponse } from '../api/types';
import { useApi } from '../api/useApi';
import { useNow } from '../api/useNow';
import { useRadar } from '../api/useRadar';
import { CityView } from '../components/city/CityView';
import { Brand } from '../components/stage/Brand';
import { useClock } from '../components/stage/HeadCard';
import { Logo } from '../components/stage/Logo';
import type { Panel } from '../engine/signLayout';
import { asOutdated, isOutdated } from '../lib/freshness';
import { keepAwake, RELOAD_CHECK_MS, reloadDue } from '../lib/kiosk';
import { bandLine, warningView } from '../lib/warnings';
import { WarningAnnouncement, WarningSign } from '../components/warnings/WarningBand';

const PANEL = 'rounded-[14px] bg-panel text-panel-ink';

/**
 * Kioskmodus für Bildschirme (docs/PLAN.md Phase 9): die Stadt im langsamen Rundflug (engine/tour.ts), dazu Überschrift,
 * Uhrzeit, die vier Werte und die Quellenzeile, in einer Schrift, die mit dem Bildschirm wächst. Gilt eine amtliche
 * Wetterwarnung, steht ihr Band unter der Überschrift. Niemand bedient: Es
 * gibt keinen Knopf, keinen Link und kein Feld, die Stadt nimmt keine Eingabe an (inert), der Mauszeiger ist weg.
 * Deshalb steht hier als Text, was sonst das Menü trägt: wo alle Quellen stehen und wessen Angebot das nicht ist.
 * Der Bildschirm bleibt an, und einmal nachts lädt die Seite neu (lib/kiosk.ts). Ein alter Stand ist gekennzeichnet
 * wie auf der Startseite (lib/freshness.ts). Die Seite steht in keinem Menü und nicht in der Sitemap.
 */
export default function KioskPage({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const live = useApi<LiveResponse>('/api/live', 60_000);
  const answer = live.status === 'ok' ? live.data : null;
  const now = useNow(30_000);
  const outdated = answer !== null && isOutdated(answer, now);
  const data = useMemo(() => (answer !== null && outdated ? asOutdated(answer) : answer), [answer, outdated]);
  const radar = useRadar(data?.rain ?? null, false);
  const weather = useMemo(() => (data === null ? null : { ...data.weather, rain: data.rain ?? null }), [data]);
  const clock = useClock();
  const warnings = useMemo(() => (data === null ? null : warningView(data.warnings, now)), [data, now]);
  const stage = useRef<HTMLElement>(null);
  // Rechtecke der Tafeln: Darunter steht kein Schild (engine/signLayout.ts)
  const [blocked, setBlocked] = useState<readonly Panel[]>([]);

  useEffect(() => keepAwake(), []);

  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    const loadedAt = Date.now();
    const timer = window.setInterval(() => {
      // Ohne Netz bliebe nach dem Neuladen womöglich nichts stehen: dann beim nächsten Mal
      if (reloadDue(loadedAt, new Date()) && navigator.onLine) {
        reloadRef.current();
      }
    }, RELOAD_CHECK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useLayoutEffect(() => {
    const root = stage.current;
    if (root === null) {
      return undefined;
    }
    const measure = () => {
      const box = root.getBoundingClientRect();
      const panels = [...root.querySelectorAll<HTMLElement>('[data-block]')]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => ({ left: Math.round(rect.left - box.left), top: Math.round(rect.top - box.top), right: Math.round(rect.right - box.left), bottom: Math.round(rect.bottom - box.top) }));
      setBlocked((previous) => (JSON.stringify(previous) === JSON.stringify(panels) ? previous : panels));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [root, ...root.querySelectorAll('[data-block]')]) {
      observer?.observe(element);
    }
    return () => observer?.disconnect();
  }, [data === null, live.status]);

  return (
    <main ref={stage} className="city-veil relative h-[100svh] cursor-none overflow-hidden bg-panel text-panel-ink">
      <div data-testid="kiosk-stadt" inert className="pointer-events-none absolute inset-0">
        <CityView
          tour
          target={null}
          weather={weather}
          radar={data?.rain?.stale === false ? radar.data : null}
          blocked={blocked}
          trains={data?.trains ?? null}
          charging={data?.charging ?? null}
          solarGlow={data?.solar.glow ?? null}
        />
      </div>
      <section aria-labelledby="schlagzeile" data-block="" className={`${PANEL} absolute left-[1.5vw] top-[1.5vw] z-10 w-[min(92vw,max(22rem,34vw))] px-[1.4vw] pb-[1.2vw] pt-[1vw] max-sm:px-4 max-sm:py-3`}>
        <p className="flex items-center gap-[0.6em] font-display text-[clamp(1rem,1.5vw,2.5rem)] font-normal">
          <span className="[&>svg]:size-[1.4em]">
            <Logo />
          </span>
          <Brand />
          <span className="ml-auto font-semibold tabular-nums">{clock}</span>
        </p>
        <h1 id="schlagzeile" aria-live="polite" className="mt-[0.4em] text-balance font-display text-[clamp(1.5rem,2.4vw,4.5rem)] font-semibold leading-tight">
          {data === null ? 'Schwabmünchen, live' : data.headline.text}
        </h1>
        {live.status === 'error' ? <p className="mt-[0.4em] text-[clamp(1rem,1.3vw,2.25rem)] text-panel-soft">Keine aktuellen Daten.</p> : null}
        {/* Amtliche Wetterwarnung: dasselbe Band wie auf der Startseite, aber ohne Bedienung; es bewegt sich nicht */}
        {warnings === null || warnings.top === null ? null : (
          <p data-testid="warnband" data-level={warnings.top.level} className="warn-band mt-[0.7em] flex items-center gap-[0.6em] border-l-[0.3em] border-(--warn) pl-[0.6em] text-[clamp(0.9rem,1.25vw,2.25rem)] leading-snug">
            <WarningSign level={warnings.top.level} size="2em" />
            <span className="min-w-0">
              <span className="block font-bold">{warnings.top.headline}</span>
              <span className="block text-panel-soft">{bandLine(warnings)}</span>
            </span>
          </p>
        )}
        {warnings === null ? null : <WarningAnnouncement view={warnings} />}
      </section>
      {/* Werte und Quellenzeile stehen übereinander am unteren Rand: Bricht die Zeile um, rücken die Werte nach oben */}
      <div className="absolute inset-x-[1.5vw] bottom-[0.5vw] z-10 flex flex-col items-center gap-[0.5vw] max-sm:gap-1.5">
        {data === null ? null : (
          <dl data-block="" className={`${PANEL} grid w-full grid-cols-2 overflow-hidden sm:grid-cols-4`}>
            {data.values.map((value) => (
              <div key={value.key} className="min-w-0 px-[1.4vw] py-[0.9vw] max-sm:px-3 max-sm:py-2">
                <dt className="truncate text-[clamp(0.875rem,1.2vw,2.25rem)] text-panel-soft">{value.label}</dt>
                <dd className={`truncate font-display text-[clamp(1.25rem,2.2vw,4rem)] font-semibold leading-snug tabular-nums ${value.stale ? 'text-panel-soft' : ''}`}>{value.value}</dd>
                <dd className="truncate text-[clamp(0.75rem,1vw,1.875rem)] text-panel-soft max-sm:hidden">{value.detail}</dd>
              </div>
            ))}
          </dl>
        )}
        <p data-block="" className="w-max max-w-full rounded-xl bg-panel/90 px-[1em] py-[0.1em] text-center text-[clamp(0.75rem,0.85vw,1.5rem)] text-panel-soft">
          Karte © OpenStreetMap-Mitwirkende · Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet · Alle Quellen: singoldlive.de/ueber · kein Angebot der Bahn, der BRB oder der Stadt
        </p>
      </div>
    </main>
  );
}
