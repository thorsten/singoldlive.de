import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { PageShell } from './components/layout/PageShell';
import { HomePage } from './pages/HomePage';
import { ImprintPage } from './pages/ImprintPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { StatusPage } from './pages/StatusPage';

/**
 * Seite als eigenes Stück. Ist es vor dem ersten Render geladen (load, siehe whenLoaded), zeichnet render die Seite
 * direkt; sonst über lazy und das Suspense in App. lazy allein hielte auch ein schon geladenes Stück beim ersten Mal
 * an: React zeichnete erst die leere Hülle und den Inhalt rund 300 ms später.
 */
function chunk(source: () => Promise<{ default: ComponentType }>): Pick<Route, 'render' | 'load'> {
  const Lazy = lazy(source);
  let Loaded: ComponentType | null = null;
  return {
    render: () => (Loaded === null ? <Lazy /> : <Loaded />),
    load: async () => {
      Loaded = (await source()).default;
    },
  };
}

// Eigenes Stück: Text und Bild der Seite gehören nicht ins Bündel der Startseite (e2e/about.spec.ts)
const about = chunk(() => import('./pages/AboutPage'));
// Eigenes Stück: Der Kioskmodus gehört nicht ins Bündel der Startseite
const kiosk = chunk(() => import('./pages/KioskPage'));

interface Route {
  title: string;
  render: () => ReactElement;
  /** Ohne Hülle: kein Sprunglink, kein Kopf, kein Formular (Kioskmodus, niemand bedient) */
  bare?: boolean;
  /** Lädt das eigene Stück der Seite; fehlt bei Seiten aus dem Hauptpaket (whenLoaded) */
  load?: () => Promise<void>;
}

/** Titel wie in src/Controller/FrontendController.php */
const ROUTES: Record<string, Route> = {
  '/': { title: 'SingoldLive – Schwabmünchen live in 3D', render: () => <HomePage /> },
  '/ueber': { title: 'Über das Projekt – SingoldLive', ...about },
  '/methodik': { title: 'Methodik – SingoldLive', render: () => <MethodologyPage /> },
  '/status': { title: 'Status – SingoldLive', render: () => <StatusPage /> },
  '/impressum': { title: 'Impressum – SingoldLive', render: () => <ImprintPage /> },
  '/datenschutz': { title: 'Datenschutz – SingoldLive', render: () => <PrivacyPage /> },
  '/kiosk': { title: 'Kiosk – SingoldLive', ...kiosk, bare: true },
};

export function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function resolve(path: string): Route {
  return ROUTES[normalizePath(path)] ?? { title: 'Seite nicht gefunden – SingoldLive', render: () => <NotFoundPage /> };
}

/**
 * Startet, sobald das eigene Stück der Seite geladen ist (main.tsx ruft damit den ersten Render von React auf). Sonst
 * zeichnete React zuerst nur die Hülle, und der Text käme ein zweites Bild später: React hält Inhalt hinter einem
 * Suspense rund 300 ms zurück, und Lighthouse rechnete dem LCP von /ueber deshalb das ganze Programm zu
 * (docs/DECISIONS.md, „LCP von /ueber“). Seiten aus dem Hauptpaket starten sofort; scheitert das Laden, startet die
 * Seite trotzdem und verhält sich wie vorher.
 */
export function whenLoaded(path: string, start: () => void): void {
  const load = resolve(path).load;
  if (load === undefined) {
    start();
    return;
  }
  void load().then(start, start);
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
