import type { LiveValue } from '../../api/types';

/**
 * Die vier Werte unten wie in der Vorlage; jeder fliegt auf Knopfdruck zu seinem Ort. Auf dem Telefon stehen sie in
 * einer Zeile, nur Bezeichnung und Zahl; die Zeile darunter zeigt dort erst die Tafel des Orts. dl/dt/dd tragen die Werte für
 * Screenreader, der Knopf (in einem eigenen dd) liegt darüber. Gleiches Markup im ersten HTML (templates/_live_hero.html.twig).
 */
export function ValueBar({
  values,
  active = null,
  onSelect,
  carded = false,
}: {
  /** Eine Karte ist offen: am Telefon ersetzt das Blatt die Werte, auf flachen Bildschirmen auch */
  carded?: boolean;
  values: LiveValue[];
  active?: LiveValue['key'] | null;
  onSelect?: (key: LiveValue['key']) => void;
}) {
  return (
    <dl data-block="" className={`${carded ? 'max-sm:hidden [@media(max-height:520px)]:hidden ' : ''}absolute bottom-14 left-2.5 right-2.5 z-10 flex overflow-hidden rounded-[14px] bg-panel text-panel-ink group-data-[pure=true]:hidden sm:bottom-[34px] sm:left-1/2 sm:right-auto sm:grid sm:w-[min(940px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:grid-cols-4`}>
      {values.map((value) => (
        <div
          key={value.key}
          className={`relative min-w-0 flex-auto border-t-4 px-2 pb-2 pt-1.5 sm:px-4 sm:pb-3 sm:pt-2.5 has-[button:hover]:bg-panel-raise ${active === value.key ? 'border-lime bg-panel-raise' : 'border-transparent'}`}
        >
          <dt className="truncate text-xs text-panel-soft sm:text-sm">{value.label}</dt>
          <dd className={`truncate font-display text-[15px] font-semibold leading-snug tabular-nums sm:text-[21px] ${value.stale ? 'text-panel-soft' : ''}`}>
            {value.value}
          </dd>
          <dd className="hidden truncate text-xs text-panel-soft sm:block" title={value.detail}>{value.detail}</dd>
          {onSelect === undefined ? null : (
            // Eigenes dd: In einer dl dürfen nur dt und dd stehen (axe: definition-list)
            <dd className="contents">
              <button
                type="button"
                aria-pressed={active === value.key}
                aria-label={`${value.label} zeigen`}
                onClick={() => onSelect(value.key)}
                className="absolute inset-0"
              />
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
