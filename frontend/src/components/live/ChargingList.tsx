import type { LiveResponse } from '../../api/types';
import { Section, StaleNote } from './Section';

const STATE = {
  free: { label: 'frei', mark: '●', className: 'text-[#2f7d32]' },
  occupied: { label: 'belegt', mark: '■', className: 'text-problem' },
  unknown: { label: 'kein Status', mark: '○', className: 'text-muted' },
} as const;

/** Ladesäulen als Text: Farbe und Zeichen, nie Farbe allein (docs/PLAN.md 5.4 und 7) */
export function ChargingList({ charging }: { charging: LiveResponse['charging'] }) {
  return (
    <Section id="laden" title="Ladesäulen" source={charging.source}>
      <StaleNote block={charging} />
      {charging.sites.length === 0 ? (
        <p className="text-muted">Keine Ladesäulen bekannt.</p>
      ) : (
        <ul className="grid gap-1 sm:grid-cols-2">
          {charging.sites.map((site) => {
            const state = STATE[site.state];
            return (
              <li key={site.id} className="flex items-baseline gap-2">
                <span aria-hidden="true" className={state.className}>
                  {state.mark}
                </span>
                <span>
                  {site.name ?? 'Ladesäule'}: <span className={state.className}>{state.label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-sm text-muted">Grün, rot oder grau ist ein Standort nach den Ladepunkten, die ihren Status melden. Viele melden keinen, sie bleiben grau.</p>
    </Section>
  );
}
