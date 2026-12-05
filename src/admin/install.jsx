// Install the admin as an app. Chrome, Edge and Android offer an install prompt (beforeinstallprompt), which the
// sidebar's "Install app" button opens. iPhone and iPad have no prompt: the button explains Share → Add to Home Screen.
// Hidden when the admin already runs as an installed app. The service worker (public/sw.js) is registered in main.jsx.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from '../ui/shared';

let deferred = null;
const subs = new Set();
const emit = () => subs.forEach(fn => fn());

/** Called once in main.jsx, before React, so an early install prompt is not missed. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferred = event; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });
}

const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function InstallButton({ tip }) {
  const prompt = useSyncExternalStore(subscribe, () => deferred);
  const [help, setHelp] = useState(false);
  const [standalone, setStandalone] = useState(isStandalone);
  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const onChange = () => setStandalone(isStandalone());
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    if (!help) return undefined;
    const onKey = event => { if (event.key === 'Escape') setHelp(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [help]);

  if (standalone || (!prompt && !isIos())) return null;
  const install = async () => {
    if (!prompt) { setHelp(true); return; }
    prompt.prompt();
    await prompt.userChoice.catch(() => null);
    deferred = null; emit();
  };
  return <>
    <li><button type="button" className="adm-install" onClick={install} data-tip={tip?.('Install app')} aria-label={tip?.('Install app')}><Icon name="download" /><span>Install app</span></button></li>
    {help && <div className="adm-dialog-backdrop" onClick={() => setHelp(false)}>
      <div className="adm-dialog adm-install-help" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={event => event.stopPropagation()}>
        <h2 id="install-title">Install on iPhone or iPad</h2>
        <ol>
          <li>Open this page in <b>Safari</b>.</li>
          <li>Tap <b>Share</b> <span aria-hidden="true">(the square with an arrow)</span>.</li>
          <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        </ol>
        <p>The admin then opens full screen from its own icon.</p>
        <div className="adm-dialog-actions"><button className="button button-primary" type="button" onClick={() => setHelp(false)} autoFocus>Got it</button></div>
      </div>
    </div>}
  </>;
}
