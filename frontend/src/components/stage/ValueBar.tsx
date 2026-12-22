import type { LiveValue } from '../../api/types';

/**
 * Die vier Werte unten wie in der Vorlage; jeder fliegt auf Knopfdruck zu seinem Ort. dl/dt/dd tragen die Werte für
 * Screenreader, der Knopf (in einem eigenen dd) liegt darüber. Gleiches Markup im ersten HTML (templates/_live_hero.html.twig).
 */
export function ValueBar({
  values,
  active = null,
  onSelect,
}: {
  values: LiveValue[];
  active?: LiveValue['key'] | null;
  onSelect?: (key: LiveValue['key']) => void;
}) {
  return (
    <dl className="absolute bottom-14 left-2.5 right-2.5 z-10 grid grid-cols-2 overflow-hidden rounded-[14px] bg-panel text-panel-ink group-data-[pure=true]:hidden sm:bottom-[34px] sm:left-1/2 sm:right-auto sm:w-[min(940px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:grid-cols-4">
      {values.map((value) => (
        <div
          key={value.key}
          className={`relative border-t-4 px-4 pb-3 pt-2.5 has-[button:hover]:bg-panel-raise ${active === value.key ? 'border-lime bg-panel-raise' : 'border-transparent'}`}
        >
          <dt className="text-sm text-panel-soft">{value.label}</dt>
          <dd className={`whitespace-nowrap font-display text-[21px] font-semibold leading-snug tabular-nums ${value.stale ? 'text-panel-soft' : ''}`}>
            {value.value}
          </dd>
          <dd className="truncate text-xs text-panel-soft">{value.detail}</dd>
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
