import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) window.dispatchEvent(new CustomEvent('sudoku-sw-update'));
    });
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Offline support could not be registered.', error));
  });
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
