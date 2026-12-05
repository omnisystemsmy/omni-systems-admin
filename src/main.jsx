import React from 'react';
import { createRoot } from 'react-dom/client';
import AdminApp from './admin/AdminApp.jsx';
import { listenForInstall } from './admin/install.jsx';
import './styles/site.css';
import './styles/omni.css';

// Installable app: catch the install prompt early, and register the service worker (public/sw.js) on the live site only.
listenForInstall();
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* the admin works without it */ }); });
}

createRoot(document.getElementById('root')).render(<AdminApp />);
