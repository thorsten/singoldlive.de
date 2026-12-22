import type { EventsResponse } from '../../api/types';
import { useApi } from '../../api/useApi';
import { clock } from '../../lib/format';
import { Section } from './Section';

/** „Gerade passiert“: die letzten Ereignisse, automatisch erzeugt (docs/PLAN.md 5.6) */
export function EventList() {
  const events = useApi<EventsResponse>('/api/events', 60_000);
  return (
    <Section id="passiert" title="Gerade passiert">
      {events.status === 'ok' && events.data.events.length > 0 ? (
        <ol className="space-y-1">
          {events.data.events.map((event) => (
            <li key={`${event.type}-${event.occurredAt}-${event.text}`} className="flex gap-3">
              <span className="tabular-nums text-muted">{clock(event.occurredAt)}</span>
              <span>{event.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted">{events.status === 'loading' ? 'Lädt …' : 'Noch nichts passiert.'}</p>
      )}
    </Section>
  );
}
