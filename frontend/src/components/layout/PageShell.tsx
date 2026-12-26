import type { ReactNode } from 'react';
import { ReportDialog } from '../../report/ReportDialog';
import { Header } from './Header';

/**
 * bare: ohne Kopfzeile (Startseite, dort stehen Zeichen und Menü über der Stadt). Eine Fußzeile gibt es nicht: Das
 * Menü (Menu.tsx) nennt die Seiten und den Hinweis, alle Quellen stehen auf /ueber#quellen (Sources.tsx). Das Formular „Fehler gefunden?“ gibt es einmal je Seite.
 */
export function PageShell({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#inhalt"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-hero"
      >
        Zum Inhalt springen
      </a>
      {bare ? null : <Header />}
      <main id="inhalt" className={bare ? 'flex-1' : 'flex-1 pb-10'}>
        {children}
      </main>
      <ReportDialog />
    </div>
  );
}
