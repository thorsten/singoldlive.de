import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { Header } from './Header';

/** bare: ohne Kopfzeile (Startseite, dort steht das Zeichen in der Tafel über der Stadt) */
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
      <main id="inhalt" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
  );
}
