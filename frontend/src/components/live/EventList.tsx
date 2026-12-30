import type { EventsResponse } from '../../api/types';
import type { ApiState } from '../../api/useApi';
import { clock } from '../../lib/format';
import { Section } from './Section';

/** Die Ereignisse als Liste mit Uhrzeit, oder ein Satz, solange keine da sind; soft: Farbe der Uhrzeit */
export function EventItems({ events, soft }: { events: ApiState<EventsResponse>; soft: string }) {
  if (events.status !== 'ok' || events.data.events.length === 0) {
    return <p className={soft}>{events.status === 'loading' ? 'Lädt …' : 'Noch nichts passiert.'}</p>;
  }
  return (
    <ol className="space-y-1">
      {events.data.events.map((event) => (
        <li key={`${event.type}-${event.occurredAt}-${event.text}`} className="flex gap-3">
          <span className={`tabular-nums ${soft}`}>{clock(event.occurredAt)}</span>
          <span>{event.text}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * „Gerade passiert“: die letzten Ereignisse, automatisch erzeugt (docs/PLAN.md 5.6). Die Antwort von /api/events lädt
 * die Startseite einmal für diese Liste und für die Karte über der Stadt (components/stage/EventsCard.tsx).
 */
export function EventList({ events }: { events: ApiState<EventsResponse> }) {
  return (
    <Section id="passiert" title="Gerade passiert">
      <EventItems events={events} soft="text-muted" />
    </Section>
  );
}
