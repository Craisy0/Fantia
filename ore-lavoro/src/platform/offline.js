// Funzionamento senza rete: il service worker (sw.js, generato da scripts/build-pages.mjs) tiene in memoria i file dell'app.
// Un nuovo sw.js si installa in silenzio; la versione nuova si vede alla riapertura successiva.
export function registerOffline() {
  if (!('serviceWorker' in navigator)) return;
  const go = () => navigator.serviceWorker.register('./sw.js').catch(() => { /* senza rete offline l'app funziona lo stesso online */ });
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
