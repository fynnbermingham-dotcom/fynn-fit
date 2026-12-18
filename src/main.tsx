import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { App } from './App';
import { registerServiceWorker } from './services/pwa';
import { useApp } from './state/store';
import { toast } from './state/toast';

void useApp.getState().init();

const root = document.getElementById('root');
if (!root) throw new Error('The page is missing its #root element.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker({
  onUpdateReady(apply) {
    toast('A new version of Fynn Fit is ready.', { action: { label: 'Update', run: apply }, duration: 20000 });
  },
});
