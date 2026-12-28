import { lazy, Suspense, type ReactElement } from 'react';
import { PageShell } from './components/layout/PageShell';
import { HomePage } from './pages/HomePage';
import { ImprintPage } from './pages/ImprintPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { StatusPage } from './pages/StatusPage';

// Eigenes Stück: Text und Bild der Seite gehören nicht ins Bündel der Startseite (e2e/about.spec.ts)
const AboutPage = lazy(() => import('./pages/AboutPage'));
// Eigenes Stück: Der Kioskmodus gehört nicht ins Bündel der Startseite
const KioskPage = lazy(() => import('./pages/KioskPage'));

interface Route {
  title: string;
  render: () => ReactElement;
  /** Ohne Hülle: kein Sprunglink, kein Kopf, kein Formular (Kioskmodus, niemand bedient) */
  bare?: boolean;
}

/** Titel wie in src/Controller/FrontendController.php */
const ROUTES: Record<string, Route> = {
  '/': { title: 'SingoldLive – Schwabmünchen live in 3D', render: () => <HomePage /> },
  '/ueber': { title: 'Über das Projekt – SingoldLive', render: () => <AboutPage /> },
  '/methodik': { title: 'Methodik – SingoldLive', render: () => <MethodologyPage /> },
  '/status': { title: 'Status – SingoldLive', render: () => <StatusPage /> },
  '/impressum': { title: 'Impressum – SingoldLive', render: () => <ImprintPage /> },
  '/datenschutz': { title: 'Datenschutz – SingoldLive', render: () => <PrivacyPage /> },
  '/kiosk': { title: 'Kiosk – SingoldLive', render: () => <KioskPage />, bare: true },
};

export function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function resolve(path: string): Route {
  return ROUTES[normalizePath(path)] ?? { title: 'Seite nicht gefunden – SingoldLive', render: () => <NotFoundPage /> };
}

export function App({ path }: { path: string }) {
  const route = resolve(path);
  document.title = route.title;

  if (route.bare === true) {
    return <Suspense fallback={null}>{route.render()}</Suspense>;
  }

  return (
    <PageShell bare={normalizePath(path) === '/'}>
      <Suspense fallback={null}>{route.render()}</Suspense>
    </PageShell>
  );
}
