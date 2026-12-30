import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { installGlobalErrorHandlers } from './lib/debug';

installGlobalErrorHandlers();

const rootEl = document.getElementById('root');
if (!rootEl) {
  console.error('[Mist&Turf][boot] Missing #root mount element in index.html');
  throw new Error('Root element #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
