import { useEffect, useId, useRef, useState } from 'react';
import { openReport } from '../../report/report';

const PAGES = [
  ['/ueber', 'Über das Projekt'],
  ['/methodik', 'Methodik'],
  ['/status', 'Status'],
] as const;

/** Klein in einer Zeile unter dem Strich; „Quellen“ ist die Liste aller Quellen auf /ueber */
const SMALL = [
  ['/ueber#quellen', 'Quellen'],
  ['/impressum', 'Impressum'],
  ['/datenschutz', 'Datenschutz'],
] as const;

const ITEM = 'flex min-h-11 w-full items-center text-base font-bold text-panel-ink underline-offset-2 hover:underline aria-[current=page]:text-lime';
const SMALL_ITEM = 'inline-flex min-h-11 items-center text-[13px] text-panel-ink underline-offset-2 hover:underline aria-[current=page]:text-lime';

/** Pfad ohne Schrägstrich am Ende, wie normalizePath in App.tsx (von dort importiert, liefe der Import im Kreis) */
const currentPath = (): string => window.location.pathname.replace(/\/+$/, '') || '/';

/**
 * Menü oben rechts statt einer Fußzeile, klein gehalten (Auftrag vom 26.12.2026, docs/DECISIONS.md): vier Einträge,
 * darunter klein Quellen, Impressum, Datenschutz und der Hinweis, dass die Seite kein Angebot der Bahn, der BRB oder
 * der Stadt ist. Die Quellen selbst stehen auf /ueber#quellen (Sources.tsx), Karte und Gebäude in der Quellenzeile
 * (SourceLine.tsx), jede Karte nennt ihre eigene. Rund 240 px breit und höchstens 280 × 300 px, ohne Scrollen
 * (e2e/about.spec.ts). Die Tafel hängt am nächsten positionierten Vorfahren (Leiste der Stadt, Kopfzeile der Tafel,
 * Kopfzeile der Unterseiten). data-block="passing": Schilder darunter stehen nicht, die anderen bleiben, wo sie sind
 * (engine/signLayout.ts). className blendet das ganze Menü je nach Breite aus, buttonClassName färbt den Knopf.
 */
export function Menu({ className = '', buttonClassName = '' }: { className?: string; buttonClassName?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const path = currentPath();

  useEffect(() => {
    if (!open) {
      return;
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        setOpen(false);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div ref={root} className={`contents ${className}`}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open ? 'Menü schließen' : 'Menü öffnen'}
        className={`grid size-11 place-items-center rounded-full ${buttonClassName}`}
        onClick={() => setOpen((value) => !value)}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M4 6.5h16M4 12h16M4 17.5h16" />
        </svg>
      </button>
      {/* Ein Klick auf einen Link schließt die Tafel: „Quellen“ auf /ueber springt nur, die Seite lädt nicht neu */}
      <div
        id={id}
        hidden={!open}
        data-block="passing"
        className="absolute right-0 top-full z-20 mt-1 w-max min-w-60 max-w-[min(280px,calc(100vw-1rem))] rounded-[14px] border border-panel-line bg-panel px-4 pb-2 pt-1 text-left font-sans text-sm font-normal text-panel-soft shadow-xl"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a') !== null) {
            setOpen(false);
          }
        }}
      >
        <nav aria-label="Weitere Seiten">
          <ul>
            {PAGES.map(([href, label]) => (
              <li key={href}>
                <a className={ITEM} href={href} aria-current={path === href ? 'page' : undefined}>
                  {label}
                </a>
              </li>
            ))}
            {/* Öffnet das Formular (report/ReportDialog.tsx), keine eigene Seite */}
            <li>
              <button
                type="button"
                className={`${ITEM} text-left`}
                onClick={() => {
                  setOpen(false);
                  openReport({ returnFocus: button.current });
                }}
              >
                Fehler gefunden?
              </button>
            </li>
          </ul>
          <ul className="flex items-center justify-between gap-x-1.5 whitespace-nowrap border-t border-panel-line">
            {SMALL.map(([href, label], index) => (
              <li key={href} className="flex items-center gap-x-1.5">
                {index === 0 ? null : <span aria-hidden="true">·</span>}
                <a className={SMALL_ITEM} href={href} aria-current={path === href ? 'page' : undefined}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {/* w-0 min-w-full: Der Hinweis bricht um und macht die Tafel nicht breiter als die Zeile darüber */}
        <p className="w-0 min-w-full text-xs leading-snug">Privates Projekt, kein Angebot der Bahn, der BRB oder der Stadt.</p>
      </div>
    </div>
  );
}
