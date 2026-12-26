import { useEffect, useId, useRef, useState } from 'react';
import { openReport } from '../../report/report';

const LINK = 'text-lime underline underline-offset-2';

const PAGES = [
  ['/methodik', 'Methodik'],
  ['/status', 'Status'],
  ['/impressum', 'Impressum'],
  ['/datenschutz', 'Datenschutz'],
] as const;

const ITEM = 'flex min-h-11 items-center text-base font-bold text-panel-ink underline-offset-2 hover:underline';

/**
 * Menü oben rechts statt einer Fußzeile: die weiteren Seiten, alle Quellen (CLAUDE.md) und wer das macht. Die Tafel
 * hängt am nächsten positionierten Vorfahren (Leiste der Stadt, Kopfzeile der Tafel, Kopfzeile der Unterseiten).
 * className blendet das ganze Menü je nach Breite aus, buttonClassName färbt den Knopf.
 */
export function Menu({ className = '', buttonClassName = '' }: { className?: string; buttonClassName?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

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
      <div
        id={id}
        hidden={!open}
        data-block=""
        className="absolute right-0 top-full z-20 mt-2 max-h-[calc(100svh-9rem)] w-80 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-[14px] border border-panel-line bg-panel p-4 text-left font-sans text-sm font-normal text-panel-soft shadow-xl"
      >
        <nav aria-label="Weitere Seiten">
          <ul>
            {PAGES.map(([href, label]) => [
              <li key={href}>
                <a className={ITEM} href={href}>
                  {label}
                </a>
              </li>,
              // „Fehler gefunden?“ nach „Status“: öffnet das Formular (report/ReportDialog.tsx), keine eigene Seite
              href === '/status' ? (
                <li key="fehler">
                  <button
                    type="button"
                    className={ITEM}
                    onClick={() => {
                      setOpen(false);
                      openReport({ returnFocus: button.current });
                    }}
                  >
                    Fehler gefunden?
                  </button>
                </li>
              ) : null,
            ])}
          </ul>
        </nav>
        <p className="mt-2 border-t border-panel-line pt-3">
          <strong className="text-panel-ink">Woher die Daten kommen.</strong> Züge: Quelle: DB InfraGO AG, OpenBoards. Solarstrom und
          Anlagen: Marktstammdatenregister. Ladesäulen: Ladesäulenregister. Buslinien: Augsburger Verkehrs- und Tarifverbund GmbH
          (AVV), CC BY 4.0, bearbeitet; Lage der Haltestellen: OpenStreetMap. Wetter:{' '}
          <a className={LINK} href="https://open-meteo.com">
            Open-Meteo
          </a>{' '}
          (CC BY 4.0). Radardaten:{' '}
          <a className={LINK} href="https://www.dwd.de">
            Deutscher Wetterdienst
          </a>
          , bearbeitet (
          <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/deed.de">
            CC BY 4.0
          </a>
          ), über Bright Sky. Karte:{' '}
          <a className={LINK} href="https://www.openstreetmap.org/copyright">
            © OpenStreetMap-Mitwirkende
          </a>
          . Gebäude und Adressen: Bayerische Vermessungsverwaltung –{' '}
          <a className={LINK} href="https://www.geodaten.bayern.de">
            www.geodaten.bayern.de
          </a>{' '}
          (CC BY 4.0, bearbeitet); Adressen, die nur OpenStreetMap kennt, nennt die Hauskarte mit dieser Quelle.{' '}
          <a className={LINK} href="/methodik">
            Was ist echt?
          </a>
        </p>
        <p className="mt-3">
          <strong className="text-panel-ink">Mein Haus.</strong> Der Stern merkt ein Haus nur in diesem Browser (localStorage), samt eigenen
          Modulen und Dachrichtung. Nichts davon geht an uns, außer Sie schicken uns eine Meldung mit Adresse.{' '}
          <a className={LINK} href="/datenschutz">
            Mehr im Datenschutzhinweis
          </a>
        </p>
        <p className="mt-3">
          <strong className="text-panel-ink">Wer das macht.</strong> Ein privates Projekt aus Schwabmünchen. Kein Angebot der Bahn, der
          BRB oder der Stadt.
        </p>
      </div>
    </div>
  );
}
