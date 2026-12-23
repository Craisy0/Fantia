// Avvio dell'app: stato, navigazione, azioni e moduli di inserimento.
import { App } from '@capacitor/app';
import * as store from './core/store.js';
import * as backup from './core/backup.js';
import { rateImpact, periodKeyOf } from './core/calc.js';
import { dateKey, dayOf, timeOf, addDays, addMonths, monthKey, fmtMoney } from './core/time.js';
import { todayView, calendarView, summaryView, settingsView, readoutHtml, chartText, esc, count } from './ui/views.js';
import { syncReminders, askPermission } from './platform/notifications.js';
import { exportFile, shareFile } from './platform/files.js';
import { keepStorage } from './platform/storage.js';
import { registerOffline } from './platform/offline.js';
import { native, pwa, ios, standalone } from './platform/env.js';
import { icon } from './ui/icons.js';

document.documentElement.lang ||= 'it';
const web = !native;
const $ = (sel) => document.querySelector(sel);
const view = $('#view');
const sheet = $('#sheet');
const box = $('#confirm');

let state = store.load(localStorage);
const today = dateKey(new Date());
const ui = { tab: 'oggi', month: monthKey(today), day: today, chartDay: null, period: periodKeyOf(state, today) };

// Versione web: giorno dell'ultimo backup e avvisi rimandati (nell'app Android non servono).
let meta = web ? backup.loadMeta(localStorage) : backup.emptyMeta();
function setMeta(next) {
  if (next === meta) return;
  meta = next;
  if (web) backup.saveMeta(localStorage, meta);
}
/** Da quando ci sono dati da proteggere (serve a contare i giorni senza backup). */
const trackData = () => { if (web) setMeta(backup.noteData(meta, state, dateKey(new Date()))); };

/** Torna al mese di conteggio in corso (dopo aver cambiato la data di inizio o i dati). */
function resetPeriod() {
  ui.period = periodKeyOf(state, dateKey(new Date()));
  ui.chartDay = null;
}

const TABS = [
  ['oggi', 'Oggi', 'clock'],
  ['calendario', 'Calendario', 'calendar-days'],
  ['riepilogo', 'Riepilogo', 'chart-column'],
  ['impostazioni', 'Impostazioni', 'sliders-horizontal'],
];

/** Dissolvenza dei contenuti e riempimento del quadrante: solo quando si cambia scheda. */
let enterTimer;
function enter() {
  view.classList.add('enter');
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => view.classList.remove('enter'), 1100);
}

// ---- Disegno ---------------------------------------------------------------

function render() {
  const now = new Date();
  const day = dateKey(now);
  const notices = web ? {
    install: pwa && ios && !standalone && backup.installDue(meta, day),   // iPhone, in una scheda di Safari
    backup: backup.backupDue(meta, state, day),
  } : {};
  view.innerHTML = {
    oggi: () => todayView(state, now, notices),
    calendario: () => calendarView(state, ui, now),
    riepilogo: () => summaryView(state, ui, now),
    impostazioni: () => settingsView(state, { native, pwa, last: meta.last, today: day }),
  }[ui.tab]();
  $('#tabs').innerHTML = TABS.map(([id, label, glyph]) => `<button class="${id === ui.tab ? 'on' : ''}" data-action="tab" data-tab="${id}"
    ${id === ui.tab ? 'aria-current="page"' : ''}>${icon(glyph, 24)}${label}</button>`).join('');
}

// Cambio di giorno a schermo acceso: ridisegna una volta al minuto.
let lastDay = dateKey(new Date());
setInterval(() => {
  const day = dateKey(new Date());
  if (day === lastDay) return;
  lastDay = day;
  if (!sheet.open && !box.open) render();
}, 60000);

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

/** Finestra di conferma dentro la pagina. Risolve true se l'utente conferma. */
function ask(text, okLabel = 'Conferma', danger = true) {
  return new Promise((resolve) => {
    // La prima riga è il titolo, il resto è il dettaglio.
    const [title, ...detail] = text.split('\n\n');
    box.innerHTML = `<div class="box"><h2>${esc(title)}</h2>${detail.length ? `<p>${esc(detail.join('\n\n'))}</p>` : ''}<div class="btn-row">
      <button class="btn ghost" data-answer="no">Annulla</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-answer="yes">${okLabel}</button></div></div>`;
    box.onclick = (e) => {
      const a = e.target.closest('[data-answer]');
      if (a) { box.close(); resolve(a.dataset.answer === 'yes'); }
    };
    box.oncancel = () => resolve(false);
    box.showModal();
  });
}

/**
 * Cambio di tariffa con turni già registrati: chiede se ricalcolare anche quelli.
 * Risolve 'all' (ricalcola i precedenti), 'new' (solo i turni nuovi) o null (annulla).
 */
function chooseRate(impact, from, to) {
  const cur = state.settings.currency;
  return new Promise((resolve) => {
    box.innerHTML = `<div class="box">
      <h2>Applicare la nuova tariffa anche ai turni già registrati?</h2>
      <p>Tariffa oraria: da ${fmtMoney(from, cur)} a ${fmtMoney(to, cur)}.
${count(impact.changed, 'turno ha', 'turni hanno')} una tariffa diversa.
Guadagno dei turni registrati: da ${fmtMoney(impact.before, cur)} a ${fmtMoney(impact.after, cur)}.</p>
      <div class="btn-col">
        <button class="btn primary" data-answer="all">Ricalcola i turni precedenti</button>
        <button class="btn ghost" data-answer="new">Solo i turni nuovi</button>
        <button class="btn plain" data-answer="no">Annulla</button>
      </div></div>`;
    box.onclick = (e) => {
      const a = e.target.closest('[data-answer]');
      if (!a) return;
      box.close();
      resolve(a.dataset.answer === 'no' ? null : a.dataset.answer);
    };
    box.oncancel = () => resolve(null);
    box.showModal();
  });
}

/** Sostituisce i dati con quelli di un backup, dopo conferma. */
async function restore(text) {
  try {
    const next = store.importBackup(text);
    const msg = `Sostituire i dati attuali?\n\nIl backup contiene ${count(next.shifts.length, 'turno', 'turni')} e ${count(next.payments.length, 'pagamento', 'pagamenti')}.`;
    if (!(await ask(msg, 'Sostituisci'))) return;
    state = next;
    resetPeriod();
    if (web) setMeta(backup.markBackup(meta, dateKey(new Date())));   // i dati ora coincidono con un file di backup
    commit();
    toast('Backup ripristinato.');
  } catch (err) { toast(err.message); }
}

/**
 * Versione web: apre il pannello di condivisione del telefono col file di backup (su iPhone: File, iCloud Drive…).
 * Va chiamata direttamente da un tocco. Se il browser non condivide file, si ripiega sul testo da copiare.
 */
async function saveBackup() {
  const day = dateKey(new Date());
  const result = await shareFile(`ore-lavoro-${day}.json`, store.exportBackup(state));
  if (result === 'shared') {
    setMeta(backup.markBackup(meta, day));
    render();
    toast('Backup salvato.');
  } else if (result === 'unsupported') backupBox('export');
}

/** Dopo un pagamento è il momento giusto per un backup: lo si propone, senza insistere. */
function offerBackup() {
  if (native || meta.last === dateKey(new Date())) return;
  box.innerHTML = `<div class="box">
    <h2>Salvare un backup?</h2>
    <p>Hai registrato un pagamento: è un buon momento per mettere al sicuro i dati. Si apre il pannello di condivisione del telefono, dove scegli dove salvare il file (per esempio File o iCloud Drive).</p>
    <div class="btn-row">
      <button class="btn ghost" data-box="close">Più tardi</button>
      <button class="btn primary" data-box="save">Salva backup</button>
    </div></div>`;
  box.oncancel = null;
  box.onclick = (e) => {
    const act = e.target.closest('[data-box]')?.dataset.box;
    if (!act) return;
    box.close();
    if (act === 'save') saveBackup();
  };
  box.showModal();
}

/** Nel browser non si possono salvare file: il backup si copia e si incolla come testo. */
function backupBox(mode) {
  const exporting = mode === 'export';
  box.innerHTML = `<div class="box">
    <h2>${exporting ? 'Esporta backup' : 'Ripristina backup'}</h2>
    <p class="hint">${exporting ? 'Copia questo testo e conservalo (nota, email, file).' : 'Incolla qui il testo di un backup, oppure scegli un file.'}</p>
    <textarea id="backup-text" rows="8" ${exporting ? 'readonly' : 'placeholder="{ ... }"'}></textarea>
    <div class="btn-row">
      <button class="btn ghost" data-box="close">Chiudi</button>
      ${exporting ? '<button class="btn primary" data-box="copy">Copia</button>'
    : '<button class="btn ghost" data-box="file">Scegli file</button><button class="btn primary" data-box="restore">Ripristina</button>'}
    </div></div>`;
  const area = box.querySelector('textarea');
  if (exporting) area.value = store.exportBackup(state);
  box.oncancel = null;
  box.onclick = async (e) => {
    const act = e.target.closest('[data-box]')?.dataset.box;
    if (act === 'close') box.close();
    if (act === 'file') { box.close(); $('#file').click(); }
    if (act === 'restore') { box.close(); restore(area.value); }
    if (act === 'copy') {
      try {
        await navigator.clipboard.writeText(area.value);
        setMeta(backup.markBackup(meta, dateKey(new Date())));
        render();
        toast('Backup copiato.');
      } catch { area.focus(); area.select(); toast('Seleziona e copia il testo.'); }
    }
  };
  box.showModal();
}

/** Salva, riallinea i promemoria e ridisegna. */
function commit({ redraw = true } = {}) {
  try { store.save(localStorage, state); } catch { toast('Salvataggio non riuscito: memoria non disponibile.'); }
  trackData();
  syncReminders(state);
  if (redraw) render();
}

// ---- Moduli ----------------------------------------------------------------

const numberOf = (v) => (v === '' ? NaN : Number(String(v).replace(',', '.')));

function openSheet(title, body, { kind, id = '' }) {
  sheet.innerHTML = `<form method="dialog" data-kind="${kind}" data-id="${id}">
    <h2>${title}</h2>
    ${body}
    <p class="error" hidden></p>
    <div class="btn-row">
      ${id ? '<button type="button" class="btn danger-ghost" data-action="delete">Elimina</button>' : ''}
      <button type="button" class="btn ghost" data-action="close-sheet">Annulla</button>
      <button type="submit" class="btn primary">Salva</button>
    </div>
  </form>`;
  sheet.showModal();
}

const field = (label, input, cls = '') => `<label class="field ${cls}"><span>${label}</span>${input}</label>`;

function shiftSheet(shift, day) {
  const body = `
    ${field('Giorno', `<input name="day" type="date" required value="${shift ? dayOf(shift.start) : day}">`)}
    ${field('Inizio', `<input name="start" type="time" required value="${shift ? timeOf(shift.start) : ''}">`)}
    ${field('Fine', `<input name="end" type="time" required value="${shift ? timeOf(shift.end) : ''}">`)}
    ${field('Nota', `<input name="note" type="text" maxlength="80" value="${shift ? esc(shift.note) : ''}" placeholder="facoltativa">`, 'stack')}
    <p class="hint">Se la fine è prima dell'inizio, il turno termina il giorno dopo.</p>`;
  openSheet(shift ? 'Modifica turno' : 'Nuovo turno', body, { kind: 'shifts', id: shift?.id });
}

function paymentSheet(payment) {
  const body = `
    ${field('Data', `<input name="day" type="date" required value="${payment?.date ?? dateKey(new Date())}">`)}
    ${field(`Importo (${state.settings.currency})`, `<input name="amount" type="number" inputmode="decimal" min="0" step="0.01" required value="${payment?.amount ?? ''}">`)}
    ${field('Nota', `<input name="note" type="text" maxlength="80" value="${payment ? esc(payment.note) : ''}" placeholder="facoltativa">`, 'stack')}`;
  openSheet(payment ? 'Modifica pagamento' : 'Pagamento ricevuto', body, { kind: 'payments', id: payment?.id });
}

function submitSheet(form) {
  const f = Object.fromEntries(new FormData(form));
  const id = form.dataset.id || null;
  const kind = form.dataset.kind;
  if (kind === 'shifts') {
    const start = `${f.day}T${f.start}`;
    const endDay = f.end <= f.start ? addDays(f.day, 1) : f.day;
    store.saveShift(state, { id, start, end: `${endDay}T${f.end}`, note: f.note });
    ui.day = f.day;
  } else {
    store.savePayment(state, { id, date: f.day, amount: numberOf(f.amount), note: f.note });
  }
  if (ui.tab === 'calendario') ui.month = monthKey(ui.day);
  return kind;
}

sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  const isNew = !e.target.dataset.id;
  try {
    const kind = submitSheet(e.target);
    sheet.close();
    commit();
    toast(kind === 'payments' ? 'Pagamento salvato' : 'Turno salvato');
    if (kind === 'payments' && isNew) offerBackup();
  } catch (err) {
    const box = sheet.querySelector('.error');
    box.textContent = err.message;
    box.hidden = false;
  }
});

// ---- Azioni ----------------------------------------------------------------

const actions = {
  tab: (el) => { if (el.dataset.tab !== ui.tab) { ui.tab = el.dataset.tab; render(); enter(); } window.scrollTo(0, 0); },
  month: (el) => {
    ui.month = addMonths(ui.month, Number(el.dataset.step));
    ui.day = ui.month === monthKey(dateKey(new Date())) ? dateKey(new Date()) : `${ui.month}-01`;
    render();
  },
  'pick-day': (el) => { ui.day = el.dataset.day; render(); },
  period: (el) => { ui.period = addMonths(ui.period, Number(el.dataset.step)); ui.chartDay = null; render(); },
  'add-shift': (el) => shiftSheet(null, el.dataset.day),
  'edit-shift': (el) => shiftSheet(state.shifts.find((x) => x.id === el.dataset.id)),
  'add-payment': () => paymentSheet(null),
  'edit-payment': (el) => paymentSheet(state.payments.find((x) => x.id === el.dataset.id)),
  'close-sheet': () => sheet.close(),
  delete: async (el) => {
    const form = el.closest('form');
    if (!(await ask('Eliminare questa registrazione?', 'Elimina'))) return;
    store.remove(state, form.dataset.kind, form.dataset.id);
    sheet.close();
    commit();
    toast('Eliminato');
  },
  'start-clear': () => {
    state.settings.startDate = '';
    resetPeriod();
    commit();
    toast('Il conteggio usa i mesi di calendario');
  },
  'reminder-day': (el) => {
    const day = Number(el.dataset.day);
    const days = state.settings.reminder.days;
    state.settings.reminder.days = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort();
    commit();
  },
  export: async () => {
    if (!native) { await saveBackup(); return; }
    try {
      await exportFile(`ore-lavoro-${dateKey(new Date())}.json`, store.exportBackup(state));
    } catch (err) { toast(`Esportazione non riuscita: ${err.message}`); }
  },
  import: () => (native ? $('#file').click() : backupBox('import')),
  'backup-later': () => { setMeta(backup.postpone(meta, dateKey(new Date()))); render(); },
  'install-later': () => { setMeta(backup.postponeInstall(meta, dateKey(new Date()))); render(); },
  wipe: async () => {
    const msg = 'Cancellare TUTTI i dati dell\'app?\n\nTurni, pagamenti e impostazioni verranno eliminati. L\'operazione non si può annullare.';
    if (!(await ask(msg, 'Cancella tutto'))) return;
    state = store.emptyState();
    resetPeriod();
    if (web) setMeta({ ...backup.emptyMeta(), install: meta.install });   // si riparte da zero: niente backup, niente dati
    commit();
    toast('Dati cancellati.');
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
});

// Impostazioni: ogni campo si salva appena modificato.
view.addEventListener('change', async (e) => {
  const key = e.target.dataset.setting;
  if (!key) return;
  const el = e.target;
  let value;
  if (el.type === 'checkbox') value = el.checked;
  else if (el.type === 'number') {
    value = numberOf(el.value);
    if (!Number.isFinite(value) || value < 0) { toast('Valore non valido.'); render(); return; }
    if (key === 'dayHours' && !(value >= 0.5 && value <= 24)) { toast('Inserisci un valore tra 0,5 e 24 ore.'); render(); return; }
  } else {
    value = el.value;
    if (!value && key !== 'startDate') { render(); return; }   // la data di inizio si può svuotare
  }
  if (key === 'reminder.enabled' && value && native && !(await askPermission())) {
    toast('Permesso notifiche negato: attivalo dalle impostazioni di Android.');
    value = false;
  }
  if (key === 'rate' && value !== state.settings.rate) {
    const impact = rateImpact(state, value);
    if (impact.changed > 0) {
      const choice = await chooseRate(impact, state.settings.rate, value);
      if (!choice) { render(); return; }               // annullato: il campo torna al valore di prima
      state.settings.rate = value;
      if (choice === 'all') {
        const n = store.applyRateToShifts(state, value);
        commit();
        toast(`Tariffa applicata a ${count(n, 'turno', 'turni')}`);
      } else {
        commit();
        toast('Tariffa valida dai prossimi turni');
      }
      return;
    }
  }
  if (key.startsWith('reminder.')) state.settings.reminder[key.slice(9)] = value;
  else state.settings[key] = value;
  if (key === 'startDate') resetPeriod();
  commit({ redraw: el.type === 'checkbox' || key === 'startDate' });
});

$('#file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  restore(await file.text());
});

// Grafico del mese: oltre al tocco, si può far scorrere il dito sulle colonne per leggere i giorni.
let scrubbing = false;
function colAt(e) {
  const chart = document.querySelector('.mchart');
  if (!chart) return null;
  const cols = chart.querySelectorAll('.mcol');
  const r = chart.getBoundingClientRect();
  const i = Math.floor(((e.clientX - r.left) / r.width) * cols.length);
  return cols[Math.min(cols.length - 1, Math.max(0, i))];
}
function pickCol(col) {
  if (!col || col.dataset.day === ui.chartDay) return;
  ui.chartDay = col.dataset.day;
  document.querySelectorAll('.mcol.sel').forEach((x) => x.classList.remove('sel'));
  col.classList.add('sel');
  document.getElementById('readout').innerHTML = readoutHtml(state, ui.chartDay);
  const chart = col.closest('.mchart');
  chart.setAttribute('aria-valuenow', [...chart.children].filter((x) => x.classList.contains('mcol')).indexOf(col) + 1);
  chart.setAttribute('aria-valuetext', chartText(state, ui.chartDay));
}
view.addEventListener('pointerdown', (e) => { if (e.target.closest('.mchart')) { scrubbing = true; pickCol(colAt(e)); } });
view.addEventListener('pointermove', (e) => { if (scrubbing) pickCol(colAt(e)); });
view.addEventListener('keydown', (e) => {
  const chart = e.target.closest?.('.mchart');
  if (!chart || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const cols = [...chart.querySelectorAll('.mcol')];
  const at = Math.max(0, cols.findIndex((x) => x.classList.contains('sel')));
  const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: cols.length - 1 }[e.key];
  pickCol(cols[Math.min(cols.length - 1, Math.max(0, next))]);
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { scrubbing = false; });

// ---- Ciclo di vita ---------------------------------------------------------

document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open && !box.open) render(); });

if (native) {
  App.addListener('backButton', () => {
    if (box.open) { box.close(); box.dispatchEvent(new Event('cancel')); }
    else if (sheet.open) sheet.close();
    else if (ui.tab !== 'oggi') actions.tab({ dataset: { tab: 'oggi' } });
    else App.minimizeApp();
  });
}

trackData();
render();
enter();
syncReminders(state);
if (web) keepStorage();          // chiede al browser di non cancellare i dati per liberare spazio
if (pwa) registerOffline();      // funzionamento senza rete (solo nella versione pubblicata come app per la Home)
