import type { Block, Departure } from '../../api/types';
import { clock } from '../../lib/format';
import { Section, StaleNote } from './Section';

function status(departure: Departure): string {
  if (departure.canceled) {
    return 'fällt aus';
  }
  if (departure.delayMin > 0 && departure.expected !== null) {
    return `+${departure.delayMin} min, ${clock(departure.expected)}`;
  }
  return 'pünktlich';
}

/** Die nächsten Abfahrten als Text: Zugart und Ziel, keine Betreiber (CLAUDE.md) */
export function Departures({ trains }: { trains: Block & { departures: Departure[] } }) {
  return (
    <Section id="zuege" title="Nächste Züge" source={trains.source}>
      <StaleNote block={trains} />
      {trains.departures.length === 0 ? (
        <p className="text-muted">{trains.stale ? 'Ohne aktuelle Daten fährt hier kein Zug.' : 'In den nächsten zwei Stunden fährt kein Zug.'}</p>
      ) : (
        <table className="w-full text-left">
          <thead className="text-sm text-muted">
            <tr>
              <th className="py-1 pr-3 font-normal">Ab</th>
              <th className="py-1 pr-3 font-normal">Zug</th>
              <th className="py-1 pr-3 font-normal">Gleis</th>
              <th className="py-1 font-normal">Stand</th>
            </tr>
          </thead>
          <tbody>
            {trains.departures.map((departure) => (
              // Zwei Züge derselben Art können zur selben Minute fahren (BRB 19:06 nach Kaufbeuren und nach Augsburg)
              <tr key={`${departure.planned}-${departure.type}-${departure.destination}-${departure.platform ?? ''}`} className="border-t border-line">
                <td className="py-2 pr-3 font-bold tabular-nums">{departure.time}</td>
                <td className="py-2 pr-3">
                  {departure.type} nach {departure.destination}
                </td>
                <td className="py-2 pr-3 tabular-nums">{departure.platform ?? '–'}</td>
                <td className={`py-2 tabular-nums ${departure.canceled || departure.delayMin >= 5 ? 'font-bold text-problem' : ''}`}>
                  {status(departure)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}
