import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installErrorLogging } from './lib/errorLog';
import { registerServiceWorker } from './lib/pwa';
import './styles/index.css';

installErrorLogging();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
