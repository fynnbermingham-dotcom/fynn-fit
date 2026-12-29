import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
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

// Offline support is set up quietly on the first visit; the only thing worth
// interrupting for is a new version.
registerServiceWorker({
  onUpdateReady(apply) {
    toast('A new version of Chapsels is ready.', { action: { label: 'Update', run: apply }, duration: 20000 });
  },
});
