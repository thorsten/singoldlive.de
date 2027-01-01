import type { StatusResponse } from '../api/types';
import { useApi } from '../api/useApi';
import { dateTime } from '../lib/format';
import { ProsePage } from './ProsePage';

/** Alter und Zustand jeder Quelle (docs/PLAN.md Abschnitt 7), aus /api/status */
export function StatusPage() {
  const status = useApi<StatusResponse>('/api/status', 60_000);

  return (
    <ProsePage title="Status">
      {/* Platz für die Tabelle vor der Antwort, sonst springt die Seite (CLS) */}
      <div className="min-h-[26rem] space-y-4">
      {status.status === 'loading' ? <p>Lädt …</p> : null}
      {status.status === 'error' ? (
        <p className="font-bold text-problem">Mindestens eine Pflichtquelle ist veraltet, oder der Status ist nicht erreichbar.</p>
      ) : null}
      {status.status === 'ok' ? (
        <>
          <p className={status.data.ok ? '' : 'font-bold text-problem'}>
            {status.data.ok ? 'Alle Pflichtquellen sind aktuell.' : 'Mindestens eine Pflichtquelle ist veraltet.'} Stand{' '}
            {dateTime(status.data.generatedAt)} Uhr.
          </p>
          {(status.data.notices ?? []).map((notice) => (
            <p key={notice.key} data-notice={notice.key}>
              Hinweis: {notice.text}
            </p>
          ))}
          <table className="w-full text-left [&_td]:border-t [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_th]:py-1 [&_th]:pr-3 [&_th]:whitespace-nowrap [&_th]:font-normal [&_th]:text-muted">
            <thead>
              <tr>
                <th>Quelle</th>
                <th>Stand</th>
                <th>Zustand</th>
                <th>Letzter Fehler</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(status.data.sources).map(([key, source]) => (
                <tr key={key}>
                  <td>{source.label}</td>
                  <td className="whitespace-nowrap tabular-nums">{source.updatedAt === null ? '–' : `${dateTime(source.updatedAt)} Uhr`}</td>
                  <td className={source.stale && source.required ? 'font-bold text-problem' : ''}>
                    {source.stale ? `veraltet (nach ${source.staleAfterMinutes} min)` : 'aktuell'}
                  </td>
                  <td className="whitespace-nowrap text-sm">{source.lastError === null ? '–' : `${dateTime(source.lastError.at)} Uhr`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      </div>
    </ProsePage>
  );
}
