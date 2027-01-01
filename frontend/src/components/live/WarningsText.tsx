import type { WarningView } from '../../lib/warnings';
import { Section } from './Section';
import { ExternalLink } from '../ExternalLink';

/**
 * Amtliche Wetterwarnungen in der Textfassung unter der Stadt: derselbe Satz wie in der Karte „Himmel“ und jede
 * Warnung im Wortlaut. Weiß die Seite es nicht, steht „gerade nicht abrufbar“ mit Link zum DWD, nie „keine Warnung“.
 */
export function WarningsText({ view }: { view: WarningView }) {
  return (
    <Section id="warnungen" title="Amtliche Wetterwarnungen">
      <p className={view.state === 'unknown' ? 'font-bold text-problem' : ''}>
        {view.text}
        {view.note === null ? null : ` ${view.note}`}
      </p>
      {view.items.map((item) => (
        <article key={item.id} className="mt-3 border-t border-line pt-3">
          <h3 className="font-bold">{item.headline}</h3>
          <p className="text-sm text-muted">
            {item.levelText} · {item.validity}
          </p>
          {item.description === null ? null : <p className="mt-1 whitespace-pre-line">{item.description}</p>}
          {item.instruction === null ? null : <p className="mt-1 whitespace-pre-line">{item.instruction}</p>}
          {item.sender === null ? null : <p className="mt-1 text-sm text-muted">Herausgeber: {item.sender}</p>}
        </article>
      ))}
      <p className="mt-3 text-sm text-muted">
        {view.attribution}.{' '}
        <ExternalLink className="text-link underline" href={view.top?.url ?? view.url}>
          Alle Warnungen beim DWD
        </ExternalLink>
        . SingoldLive ist kein Warndienst und meldet sich nicht von selbst. Für Warnungen aufs Telefon: Warn-App NINA oder WarnWetter. Im Notfall 112.
      </p>
    </Section>
  );
}
