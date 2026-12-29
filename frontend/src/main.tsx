import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, whenLoaded } from './App';
import { afterFirstHtml } from './lib/firstHtml';
import { registerServiceWorker } from './lib/serviceWorker';
import './styles/app.css';

const container = document.getElementById('app');
if (container) {
  const path = window.location.pathname;
  afterFirstHtml(container, () => {
    whenLoaded(path, () => {
      createRoot(container).render(
        <StrictMode>
          <App path={path} />
        </StrictMode>,
      );
    });
  });
}

registerServiceWorker(import.meta.env.PROD);
