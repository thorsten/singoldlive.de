import type { ReactElement } from 'react';
import { PageShell } from './components/layout/PageShell';
import { HomePage } from './pages/HomePage';
import { ImprintPage } from './pages/ImprintPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';

interface Route {
  title: string;
  render: () => ReactElement;
}

/** Titel wie in src/Controller/FrontendController.php */
const ROUTES: Record<string, Route> = {
  '/': { title: 'Singoldlive – Schwabmünchen live in 3D', render: () => <HomePage /> },
  '/impressum': { title: 'Impressum – Singoldlive', render: () => <ImprintPage /> },
  '/datenschutz': { title: 'Datenschutz – Singoldlive', render: () => <PrivacyPage /> },
};

export function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function resolve(path: string): Route {
  return ROUTES[normalizePath(path)] ?? { title: 'Seite nicht gefunden – Singoldlive', render: () => <NotFoundPage /> };
}

export function App({ path }: { path: string }) {
  const route = resolve(path);
  document.title = route.title;

  return <PageShell>{route.render()}</PageShell>;
}
