// Dove gira l'app: nell'APK Android (native), come app aggiunta alla Home di un iPhone (pwa) o in una pagina web.
import { Capacitor } from '@capacitor/core';

export const native = Capacitor.isNativePlatform();
/** Versione pubblicata come app installabile (npm run pages): non esiste nell'APK né nella pagina di prova. */
export const pwa = import.meta.env.VITE_PWA === '1' && !native;

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
/** iPhone e iPad (l'iPad moderno si presenta come un Mac con lo schermo a tocco). */
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
/** Aperta dall'icona sulla Home e non da una scheda del browser. */
export const standalone = !native && typeof navigator !== 'undefined'
  && (navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches);
