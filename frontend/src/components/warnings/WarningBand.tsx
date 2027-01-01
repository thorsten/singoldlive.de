import { announcement, bandLine, type WarningView } from '../../lib/warnings';
import { ExternalLink } from '../ExternalLink';

/** Zeichen der Stufe: Dreieck mit der Ziffer, bei unbekannter Stufe mit Ausrufezeichen. Die Farbe setzt .warn-band */
export function WarningSign({ level, size = 30 }: { level: number; size?: number | string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 30 30" className="shrink-0 text-(--warn)">
      <path d="M15 3.5 28 26.5H2Z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <text x="15" y="23" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">
        {level > 0 ? level : '!'}
      </text>
    </svg>
  );
}

/**
 * Band der amtlichen Wetterwarnung: unter der Überschrift, am Telefon unter der Kopfleiste (--head-bottom misst die
 * Startseite). Es zeigt die Warnung mit der höchsten Stufe im Wortlaut des DWD, die Stufe als Wort und Zeichen, bis
 * wann oder ab wann sie gilt und wie viele es außerdem gibt. Ein Tipp öffnet die Karte. Es bewegt sich nicht, blinkt
 * nicht und sperrt seine Fläche für Schilder (data-block="warning"). „Nur Stadt“ blendet es aus, außer die Stufe ist
 * hoch (view.prominent). Das gleiche Markup schreibt der Server ins erste HTML (templates/_live_hero.html.twig).
 */
export function WarningBand({ view, open, onToggle }: { view: WarningView; open: boolean; onToggle: () => void }) {
  const top = view.top;
  if (top === null) {
    return null;
  }
  return (
    <button
      type="button"
      data-block="warning"
      data-level={top.level}
      aria-expanded={open}
      className={`warn-band z-10 flex min-h-11 items-center gap-2.5 rounded-[14px] border-l-[6px] border-(--warn) bg-panel py-2 pl-3 pr-2 text-left text-panel-ink max-sm:absolute max-sm:inset-x-2 max-sm:top-[calc(var(--head-bottom,60px)+4px)] max-sm:w-[calc(100%-1rem)] sm:w-full${view.prominent ? '' : ' group-data-[pure=true]:hidden'}`}
      onClick={onToggle}
    >
      <WarningSign level={top.level} />
      <span className="min-w-0 flex-1">
        {/* Der Name des Knopfs ist sein sichtbarer Text, davor für Screenreader, was der Tipp tut */}
        <span className="sr-only">Amtliche Wetterwarnung ansehen: </span>
        <span className="block text-[15px] font-bold leading-snug">{top.headline}</span>
        <span className="block text-sm text-panel-soft">{bandLine(view)}</span>
      </span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-panel-soft">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

/**
 * Meldung für Screenreader: role="status", ab hoher Stufe role="alert". Der Text nennt nur Überschrift und Anzahl
 * (lib/warnings.ts, announcement) und ändert sich deshalb nur, wenn sich die Warnungen ändern: Vorgelesen wird beim
 * Erscheinen, nicht bei jedem Abruf.
 */
export function WarningAnnouncement({ view }: { view: WarningView }) {
  if (view.top === null) {
    return null;
  }
  return (
    <p className="sr-only" role={view.prominent ? 'alert' : 'status'} data-testid="warnmeldung">
      {announcement(view)}
    </p>
  );
}

/**
 * Zeile in der Karte „Himmel“: „Keine amtliche Wetterwarnung für Schwabmünchen. Stand 19:35 Uhr.“ nur nach einem
 * frischen Abruf ohne Warnung. Weiß die Seite es nicht, steht „gerade nicht abrufbar“ mit Link zum DWD.
 */
export function WarningLine({ view, onOpen }: { view: WarningView; onOpen: () => void }) {
  return (
    <p data-testid="warnzeile" className="mt-2 text-sm">
      {view.text}{' '}
      {view.top !== null ? (
        <button type="button" className="font-bold text-lime underline underline-offset-2" onClick={onOpen}>
          {view.more > 0 ? 'Warnungen ansehen' : 'Warnung ansehen'}
        </button>
      ) : view.state === 'unknown' ? (
        <ExternalLink className="text-lime underline underline-offset-2" href={view.url}>
          Warnungen beim DWD
        </ExternalLink>
      ) : null}
    </p>
  );
}
