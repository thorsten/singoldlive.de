import type { LiveResponse } from '../../api/types';

/**
 * Überschrift und die vier Werte (docs/PLAN.md Abschnitt 1 und 7). Das gleiche Markup schreibt der Server ins erste HTML
 * (templates/_live_hero.html.twig): Beim Wechsel zu React verschiebt sich nichts. Änderungen an beiden Stellen nachziehen.
 */
export function LiveHero({ live }: { live: LiveResponse | null }) {
  return (
    <section className="bg-hero pb-10 pt-6 text-white" aria-labelledby="schlagzeile">
      <div className="container-page">
        <h1 id="schlagzeile" className="font-display text-3xl font-bold sm:text-5xl" aria-live="polite">
          {live === null ? 'Schwabmünchen, live' : live.headline.text}
        </h1>
        <dl className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(live?.values ?? []).map((value) => (
            <div key={value.key} className="rounded-2xl bg-hero-card p-4">
              <dt className="text-sm text-hero-muted">{value.label}</dt>
              <dd className={`mt-1 font-display text-2xl font-bold tabular-nums ${value.stale ? 'text-hero-muted' : 'text-sun'}`}>
                {value.value}
              </dd>
              <dd className="mt-1 text-sm text-hero-muted">{value.detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
