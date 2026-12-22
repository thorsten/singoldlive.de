import type { ReactElement } from 'react';
import { PageShell } from './components/layout/PageShell';
import { HomePage } from './pages/HomePage';
import { ImprintPage } from './pages/ImprintPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { StatusPage } from './pages/StatusPage';

interface Route {
  title: string;
  render: () => ReactElement;
}

/** Titel wie in src/Controller/FrontendController.php */
const ROUTES: Record<string, Route> = {
  '/': { title: 'SingoldLive – Schwabmünchen live in 3D', render: () => <HomePage /> },
  '/methodik': { title: 'Methodik – SingoldLive', render: () => <MethodologyPage /> },
  '/status': { title: 'Status – SingoldLive', render: () => <StatusPage /> },
  '/impressum': { title: 'Impressum – SingoldLive', render: () => <ImprintPage /> },
  '/datenschutz': { title: 'Datenschutz – SingoldLive', render: () => <PrivacyPage /> },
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

  return <PageShell bare={normalizePath(path) === '/'}>{route.render()}</PageShell>;
}
