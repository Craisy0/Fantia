// Promemoria di backup per la versione web: lì i dati stanno nella memoria del browser e possono andare persi.
// Le date sono giorni "YYYY-MM-DD". Lo stato vive in una chiave a parte (riguarda questo dispositivo, non i dati)
// e non entra nel file di backup.
import { addDays, daysBetween } from './time.js';

export const BACKUP_KEY = 'ore-lavoro:backup';
export const STALE_DAYS = 7;       // dopo quanti giorni l'app suggerisce un nuovo backup
export const SNOOZE_DAYS = 2;      // «Più tardi» nasconde l'avviso del backup per due giorni
export const INSTALL_SNOOZE_DAYS = 3;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v) => (typeof v === 'string' && DAY.test(v) ? v : '');

/**
 * last: giorno dell'ultimo backup; since: giorno in cui sono comparsi i primi dati (serve a contare i giorni
 * se non c'è mai stato un backup); snooze/install: fino a che giorno restano nascosti i due avvisi.
 */
export const emptyMeta = () => ({ last: '', since: '', snooze: '', install: '' });

export function loadMeta(storage) {
  try {
    const raw = JSON.parse(storage.getItem(BACKUP_KEY) || '{}');
    return { last: day(raw.last), since: day(raw.since), snooze: day(raw.snooze), install: day(raw.install) };
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(storage, meta) {
  try { storage.setItem(BACKUP_KEY, JSON.stringify(meta)); } catch { /* memoria piena o non disponibile: gli avvisi sono facoltativi */ }
}

export const hasData = (state) => state.shifts.length + state.payments.length > 0;

/** Ricorda da quando ci sono dati da proteggere. Restituisce lo stesso oggetto se non cambia nulla. */
export function noteData(meta, state, today) {
  return hasData(state) && !meta.since ? { ...meta, since: today } : meta;
}

/** Giorni dall'ultimo backup (o da quando ci sono dati, se non ce n'è mai stato uno); null se non c'è nulla da proteggere. */
export function backupAge(meta, state, today) {
  if (!hasData(state)) return null;
  return Math.max(0, daysBetween(meta.last || meta.since || today, today));
}

/** Avviso di Oggi: serve se il backup è vecchio e non è stato rimandato. */
export function backupDue(meta, state, today) {
  const age = backupAge(meta, state, today);
  if (age === null || age < STALE_DAYS) return null;
  if (meta.snooze && today < meta.snooze) return null;
  return { days: age, never: !meta.last };
}

/** Guida per aggiungere l'app alla Home: serve finché non è stata rimandata. */
export const installDue = (meta, today) => !(meta.install && today < meta.install);

export const markBackup = (meta, today) => ({ ...meta, last: today, since: meta.since || today, snooze: '' });
export const postpone = (meta, today) => ({ ...meta, snooze: addDays(today, SNOOZE_DAYS) });
export const postponeInstall = (meta, today) => ({ ...meta, install: addDays(today, INSTALL_SNOOZE_DAYS) });

/** 0 -> "oggi", 1 -> "ieri", 5 -> "5 giorni fa". */
export const agoText = (days) => (days <= 0 ? 'oggi' : days === 1 ? 'ieri' : `${days} giorni fa`);
