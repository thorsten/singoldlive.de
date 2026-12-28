import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { afterFirstHtml } from './lib/firstHtml';
import { registerServiceWorker } from './lib/serviceWorker';
import './styles/app.css';

const container = document.getElementById('app');
if (container) {
  afterFirstHtml(container, () => {
    createRoot(container).render(
      <StrictMode>
        <App path={window.location.pathname} />
      </StrictMode>,
    );
  });
}

registerServiceWorker(import.meta.env.PROD);
