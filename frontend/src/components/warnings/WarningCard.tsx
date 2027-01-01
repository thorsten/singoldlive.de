import type { Ref } from 'react';
import type { WarningItem } from '../../api/types';
import { clock } from '../../lib/format';
import type { WarningView } from '../../lib/warnings';
import { StageCard } from '../house/StageCard';
import { SourceText } from '../stage/SourceLine';
import { WarningSign } from './WarningBand';
import { ExternalLink } from '../ExternalLink';

const LINK = 'text-lime underline underline-offset-2';

/**
 * Eine Warnung im Wortlaut des Deutschen Wetterdienstes: Überschrift, Stufe, gültig von bis, Beschreibung, Hinweise
 * und Herausgeber. Die Texte stehen als Text im Dokument (React setzt sie als Textknoten, nie als HTML); Zeilenumbrüche
 * bleiben über whitespace-pre-line. GROSSBUCHSTABEN bleiben, wie der DWD sie schreibt.
 */
function Warning({ item, heading }: { item: WarningItem; heading: boolean }) {
  return (
    <article data-level={item.level} className="warn-band mt-2.5 border-l-[6px] border-(--warn) pl-3">
      {heading ? <h3 className="font-display text-base font-semibold leading-snug">{item.headline}</h3> : null}
      <p className="flex items-center gap-2 text-sm font-bold">
        <WarningSign level={item.level} size={22} />
        {item.levelText}
      </p>
      <p className="text-sm">{item.validity}</p>
      {item.description === null ? null : (
        <p data-testid="warntext" className="mt-1.5 whitespace-pre-line text-sm">
          {item.description}
        </p>
      )}
      {item.instruction === null ? null : (
        <p data-testid="warnhinweis" className="mt-1.5 whitespace-pre-line text-sm">
          {item.instruction}
        </p>
      )}
      {item.sender === null ? null : <p className="mt-1.5 text-xs text-panel-soft">Herausgeber: {item.sender}</p>}
    </article>
  );
}

/**
 * Karte nach einem Tipp aufs Band (am Telefon das Blatt von unten): jede Warnung im Wortlaut, Stand, Link zu allen
 * Warnungen beim DWD, Quellenvermerk und der Hinweis, dass SingoldLive kein Warndienst ist. Ohne Logos der Warn-Apps.
 */
export function WarningCard({ view, onClose, cardRef }: { view: WarningView; onClose: () => void; cardRef?: Ref<HTMLElement> }) {
  const [first] = view.items;
  const single = view.items.length === 1 && first !== undefined;
  return (
    <StageCard
      cardRef={cardRef}
      label="Amtliche Wetterwarnung"
      title={single ? first.headline : view.items.length === 0 ? 'Amtliche Wetterwarnungen' : `${view.items.length} amtliche Wetterwarnungen`}
      closeLabel="Warnung schließen"
      onClose={onClose}
      footer={<SourceText />}
    >
      {view.items.length === 0 ? <p className="mt-1 text-sm">{view.text}</p> : null}
      {view.items.map((item) => (
        <Warning key={item.id} item={item} heading={!single} />
      ))}
      <p className="mt-3 text-sm">
        <ExternalLink className={LINK} href={first?.url ?? view.url}>
          Alle Warnungen beim DWD
        </ExternalLink>
      </p>
      <p className="mt-1.5 text-xs text-panel-soft">
        {view.note ?? (view.updatedAt === null ? 'Kein aktueller Stand.' : `Stand ${clock(view.updatedAt)} Uhr.`)} {view.attribution}.{' '}
        <a className={LINK} href="/methodik#warnungen">
          Was zeigen wir?
        </a>
      </p>
      <p className="mt-2 border-t border-panel-line pt-2 text-xs text-panel-soft">
        SingoldLive ist kein Warndienst und meldet sich nicht von selbst. Für Warnungen aufs Telefon: Warn-App NINA oder WarnWetter. Im Notfall 112.
      </p>
    </StageCard>
  );
}
