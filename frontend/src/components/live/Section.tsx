import type { ReactNode } from 'react';
import type { Block } from '../../api/types';
import { dateTime } from '../../lib/format';

export function Section({ id, title, source, children }: { id: string; title: string; source?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titel`} className="card">
      <h2 id={`${id}-titel`} className="text-h2 font-bold">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
      {source === undefined ? null : <p className="mt-3 text-sm text-muted">Quelle: {source}</p>}
    </section>
  );
}

/** Hinweis bei veralteten Daten (docs/PLAN.md 5.1), mit dem Stand */
export function StaleNote({ block }: { block: Block }) {
  if (!block.stale) {
    return null;
  }
  return (
    <p className="mb-3 font-bold text-problem">
      Keine aktuellen Daten{block.updatedAt === null ? '.' : `, letzter Stand ${dateTime(block.updatedAt)} Uhr.`}
    </p>
  );
}
