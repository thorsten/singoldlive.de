import type { Ref } from 'react';
import type { EventsResponse } from '../../api/types';
import type { ApiState } from '../../api/useApi';
import { StageCard } from '../house/StageCard';
import { EventItems } from '../live/EventList';
import { SourceText } from './SourceLine';

/**
 * „Gerade passiert“ als Karte über der Stadt (am Telefon im Blatt von unten): dieselben Ereignisse wie in der
 * Textfassung, mit Uhrzeit. Sie öffnet sich mit einem Tipp auf die Überschrift (HeadCard.tsx) und bewegt die Stadt nicht.
 */
export function EventsCard({ events, onClose, cardRef }: { events: ApiState<EventsResponse>; onClose: () => void; cardRef?: Ref<HTMLElement> }) {
  return (
    <StageCard cardRef={cardRef} label="Ansicht Gerade passiert" closeLabel="Ansicht schließen" onClose={onClose} title="Gerade passiert" footer={<SourceText />}>
      <div className="mt-1 text-sm">
        <EventItems events={events} soft="text-panel-soft" />
      </div>
      <p className="mt-1.5 text-xs text-panel-soft">
        Die Liste entsteht automatisch aus den Daten der Seite.{' '}
        <a className="text-lime underline underline-offset-2" href="/methodik">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}
