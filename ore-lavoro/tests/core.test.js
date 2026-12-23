import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDuration, weekStart, monthRange, addMonths, parseStamp, addDays, daysBetween } from '../src/core/time.js';
import { easter, holidayName, isFestive } from '../src/core/holidays.js';
import { daySummary, periodSummary, weekSummary, payBalance, rateImpact, periodRange, periodKeyOf } from '../src/core/calc.js';
import * as store from '../src/core/store.js';
import * as backup from '../src/core/backup.js';
import { dateKey } from '../src/core/time.js';

const at = (s) => parseStamp(s);
function stateWith(shifts = [], settings = {}) {
  const st = store.emptyState();
  Object.assign(st.settings, settings);
  for (const s of shifts) store.saveShift(st, s);
  return st;
}

test('tempo: formati e intervalli', () => {
  assert.equal(fmtDuration(485), '8h 05m');
  assert.equal(fmtDuration(-90), '-1h 30m');
  assert.equal(weekStart('2026-11-17'), '2026-11-16'); // martedì -> lunedì
  assert.equal(weekStart('2026-11-22'), '2026-11-16'); // domenica -> lunedì
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('festività italiane', () => {
  assert.equal(dateKey(easter(2026)), '2026-04-05');
  assert.equal(dateKey(easter(2027)), '2027-03-28');
  assert.equal(holidayName('2026-04-06'), 'Lunedì dell\'Angelo');
  assert.equal(holidayName('2026-12-25'), 'Natale');
  assert.equal(holidayName('2026-10-04'), 'San Francesco');
  assert.equal(holidayName('2025-10-04'), null);
  assert.equal(isFestive('2026-11-22'), true);          // domenica
  assert.equal(isFestive('2026-12-25'), true);          // Natale
  assert.equal(isFestive('2026-11-17'), false);
});

test('giorno normale: 8 ore a 10 €/h = 80 €', () => {
  const st = stateWith([{ start: '2026-11-17T08:00', end: '2026-11-17T16:00' }]);
  const d = daySummary(st, '2026-11-17');
  assert.equal(d.netMin, 480);
  assert.equal(d.pay, 80);
});

test('più turni nello stesso giorno si sommano, senza maggiorazioni', () => {
  const st = stateWith([
    { start: '2026-11-17T06:00', end: '2026-11-17T12:00' },
    { start: '2026-11-17T13:00', end: '2026-11-17T17:00' },
  ]);
  const d = daySummary(st, '2026-11-17');
  assert.equal(d.netMin, 600);
  assert.equal(d.shifts.length, 2);
  assert.equal(d.pay, 100);
});

test('la tariffa si fissa alla creazione del turno e non cambia con le impostazioni', () => {
  const st = stateWith([{ start: '2026-11-17T08:00', end: '2026-11-17T10:00' }]);
  st.settings.rate = 20;
  store.saveShift(st, { start: '2026-11-18T08:00', end: '2026-11-18T10:00' });
  assert.equal(daySummary(st, '2026-11-17').pay, 20);
  assert.equal(daySummary(st, '2026-11-18').pay, 40);
  // modificare un turno esistente non gli cambia la tariffa
  store.saveShift(st, { id: st.shifts[0].id, start: '2026-11-17T08:00', end: '2026-11-17T11:00' });
  assert.equal(daySummary(st, '2026-11-17').pay, 30);
});

test('cambio di tariffa: effetto sui turni già registrati e applicazione a tutti', () => {
  const st = stateWith([
    { start: '2026-11-17T08:00', end: '2026-11-17T12:00' },   // 4 h
    { start: '2026-11-18T08:00', end: '2026-11-18T10:00' },   // 2 h
  ]);
  assert.deepEqual(rateImpact(st, 10), { changed: 0, before: 60, after: 60 });
  assert.deepEqual(rateImpact(st, 15), { changed: 2, before: 60, after: 90 });
  assert.deepEqual(rateImpact(stateWith(), 15), { changed: 0, before: 0, after: 0 });

  st.settings.rate = 15;                                    // i turni nuovi prendono 15, i vecchi restano a 10
  store.saveShift(st, { start: '2026-11-19T08:00', end: '2026-11-19T09:00' });
  assert.deepEqual(rateImpact(st, 15), { changed: 2, before: 75, after: 105 });   // tutti e 3 i turni (7 h) a 15 €
  assert.equal(periodSummary(st, '2026-11').pay, 75);

  assert.equal(store.applyRateToShifts(st, 15), 2);
  assert.deepEqual(st.shifts.map((s) => s.rate), [15, 15, 15]);
  assert.equal(periodSummary(st, '2026-11').pay, 105);      // 7 h x 15
  assert.equal(store.applyRateToShifts(st, 15), 0);        // già tutti a 15
  assert.throws(() => store.applyRateToShifts(st, -1), /non valida/);
  assert.throws(() => store.applyRateToShifts(st, NaN), /non valida/);
});

test('domeniche e festivi non cambiano la paga', () => {
  const st = stateWith([
    { start: '2026-12-25T09:00', end: '2026-12-25T13:00' },
    { start: '2026-11-21T22:00', end: '2026-11-22T02:00' },
  ]);
  assert.equal(daySummary(st, '2026-12-25').pay, 40);
  assert.equal(daySummary(st, '2026-11-21').pay, 40);
});

test('validazione dei turni manuali', () => {
  const st = stateWith([{ start: '2026-11-17T08:00', end: '2026-11-17T12:00' }]);
  const bad = (x, msg) => assert.throws(() => store.saveShift(st, x), msg);
  bad({ start: '2026-11-17T12:00', end: '2026-11-17T11:00' }, /dopo/);
  bad({ start: '2026-11-17T11:00', end: '2026-11-17T13:00' }, /sovrappone/);
  bad({ start: '2026-11-18T08:00', end: '2026-11-19T09:00' }, /24 ore/);
  // turno adiacente ammesso; modifica dello stesso turno ammessa
  store.saveShift(st, { start: '2026-11-17T12:00', end: '2026-11-17T13:00' });
  store.saveShift(st, { id: st.shifts[0].id, start: '2026-11-17T07:00', end: '2026-11-17T12:00' });
  assert.equal(st.shifts.length, 2);
  assert.equal(st.shifts[0].start, '2026-11-17T07:00');
});

test('riepiloghi e saldi', () => {
  const st = stateWith([
    { start: '2026-11-16T08:00', end: '2026-11-16T16:00' },
    { start: '2026-11-17T08:00', end: '2026-11-17T12:00' },
    { start: '2026-12-01T08:00', end: '2026-12-01T12:00' },
  ], { monthlyTargetHours: 20 });
  store.savePayment(st, { date: '2026-11-30', amount: 50 });

  const m = periodSummary(st, '2026-11');
  assert.equal(m.netMin, 720);
  assert.equal(m.daysWorked, 2);
  assert.equal(m.pay, 120);
  assert.equal(m.hoursBalanceMin, 720 - 1200);
  assert.equal(m.payments, 50);
  assert.equal(weekSummary(st, '2026-11-16').netMin, 720);
  assert.deepEqual(payBalance(st), { earned: 160, paid: 50, due: 110 });
  assert.equal(periodSummary(stateWith(), '2026-11').hoursBalanceMin, null);
});

test('mese di conteggio: estremi dal giorno scelto al giorno prima del mese dopo', () => {
  const st = stateWith();
  // senza data: mese di calendario
  assert.deepEqual(periodRange(st, '2026-11'), { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(periodKeyOf(st, '2026-12-02'), '2026-12');

  st.settings.startDate = '2026-11-12';
  assert.deepEqual(periodRange(st, '2026-11'), { from: '2026-11-12', to: '2026-12-11' });
  assert.deepEqual(periodRange(st, '2026-12'), { from: '2026-12-12', to: '2027-01-11' });   // a cavallo d'anno
  assert.deepEqual(periodRange(st, '2026-10'), { from: '2026-10-12', to: '2026-11-11' });
  assert.equal(periodKeyOf(st, '2026-12-02'), '2026-11');     // il 2 dicembre è ancora nel periodo dal 12 novembre
  assert.equal(periodKeyOf(st, '2026-12-11'), '2026-11');     // ultimo giorno del periodo
  assert.equal(periodKeyOf(st, '2026-12-12'), '2026-12');     // primo giorno del periodo dopo
  assert.equal(periodKeyOf(st, '2026-11-12'), '2026-11');

  // giorno 31: nei mesi più corti il periodo inizia l'ultimo giorno, senza buchi né sovrapposizioni
  st.settings.startDate = '2027-01-31';
  assert.deepEqual(periodRange(st, '2027-01'), { from: '2027-01-31', to: '2027-02-27' });
  assert.deepEqual(periodRange(st, '2027-02'), { from: '2027-02-28', to: '2027-03-30' });
  assert.deepEqual(periodRange(st, '2027-03'), { from: '2027-03-31', to: '2027-04-29' });
  assert.equal(periodKeyOf(st, '2027-02-27'), '2027-01');
  assert.equal(periodKeyOf(st, '2027-02-28'), '2027-02');
});

test('mese di conteggio: ore, guadagno, obiettivo e saldo ore del periodo', () => {
  const st = stateWith([
    { start: '2026-11-05T08:00', end: '2026-11-05T12:00' },   // 4 h, prima del 12 novembre
    { start: '2026-11-13T08:00', end: '2026-11-13T16:00' },   // 8 h
    { start: '2026-12-05T08:00', end: '2026-12-05T14:00' },   // 6 h
    { start: '2026-12-12T08:00', end: '2026-12-12T12:00' },   // 4 h, periodo dopo
  ], { monthlyTargetHours: 20 });
  store.savePayment(st, { date: '2026-11-08', amount: 30 });
  store.savePayment(st, { date: '2026-12-14', amount: 50 });

  // mesi di calendario: novembre = 5 e 13 nov
  let m = periodSummary(st, '2026-11');
  assert.equal(m.netMin, 12 * 60);
  assert.equal(m.hoursBalanceMin, -8 * 60);

  // mese di conteggio dal 12 novembre: 13 nov + 5 dic = 14 h, guadagno 140, obiettivo intero
  st.settings.startDate = '2026-11-12';
  m = periodSummary(st, '2026-11');
  assert.equal(m.from, '2026-11-12'); assert.equal(m.to, '2026-12-11');
  assert.equal(m.netMin, 14 * 60);
  assert.equal(m.pay, 140);
  assert.equal(m.daysWorked, 2);
  assert.equal(m.targetMin, 20 * 60);
  assert.equal(m.hoursBalanceMin, -6 * 60);
  assert.equal(m.beforeStart, false);
  assert.equal(m.payments, 0);                                 // il 30 € dell'8 nov e il 50 € del 14 dic sono fuori

  m = periodSummary(st, '2026-12');                            // dal 12 dicembre al 11 gennaio
  assert.equal(m.netMin, 4 * 60);
  assert.equal(m.payments, 50);
  assert.equal(m.hoursBalanceMin, -16 * 60);

  const before = periodSummary(st, '2026-10');                 // dal 12 ottobre all'11 novembre: finisce prima della data
  assert.equal(before.beforeStart, true);
  assert.equal(before.hoursBalanceMin, null);
  assert.equal(before.netMin, 4 * 60);                         // il turno del 5 nov resta visibile nelle ore

  // il saldo paga conta dalla data in poi: 18 h x 10 = 180, ricevuto solo il 50 € del 14 dic
  assert.deepEqual(payBalance(st), { earned: 180, paid: 50, due: 130 });
  st.settings.startDate = '2027-01-01';                        // data futura: niente da contare ancora
  assert.deepEqual(payBalance(st), { earned: 0, paid: 0, due: 0 });
});

test('ore di una giornata: predefinito 6, valori fuori scala ripristinati', () => {
  assert.equal(store.emptyState().settings.dayHours, 6);
  const imp = (v) => store.importBackup(JSON.stringify({ version: 1, settings: { dayHours: v }, shifts: [] })).settings.dayHours;
  assert.equal(imp(7.5), 7.5);
  assert.equal(imp(8), 8);
  for (const bad of [0, -1, 0.2, 25, 'x', null]) assert.equal(imp(bad), 6);
  // un backup di una versione precedente, senza il campo, riceve il valore predefinito
  assert.equal(store.importBackup(JSON.stringify({ version: 1, settings: { rate: 9 }, shifts: [] })).settings.dayHours, 6);
});

test('validazione della data di inizio nel backup', () => {
  const keep = store.importBackup(JSON.stringify({ version: 1, settings: { startDate: '2026-11-12' }, shifts: [] }));
  assert.equal(keep.settings.startDate, '2026-11-12');
  for (const bad of ['12/11/2026', 'domani', '2026-13', 5]) {
    assert.equal(store.importBackup(JSON.stringify({ version: 1, settings: { startDate: bad }, shifts: [] })).settings.startDate, '');
  }
  assert.equal(store.emptyState().settings.startDate, '');
});

test('backup: andata e ritorno, file non validi rifiutati', () => {
  const st = stateWith([{ start: '2026-11-17T08:00', end: '2026-11-17T12:00', note: 'bar' }], { rate: 12.5 });
  store.savePayment(st, { date: '2026-11-30', amount: 50 });
  const back = store.importBackup(store.exportBackup(st));
  assert.deepEqual(back, st);
  assert.throws(() => store.importBackup('ciao'), /leggibile/);
  assert.throws(() => store.importBackup('{"a":1}'), /non è un backup/);
  assert.throws(() => store.importBackup(JSON.stringify({ version: 99, shifts: [] })), /più recente/);
  assert.throws(() => store.importBackup(JSON.stringify({ shifts: [{ start: 'x', end: 'y' }] })), /non valido/);
  // un backup vecchio senza alcune impostazioni riceve i valori predefiniti
  const old = store.importBackup(JSON.stringify({ version: 1, settings: { rate: 9 }, shifts: [] }));
  assert.equal(old.settings.rate, 9);
  assert.equal(old.settings.monthlyTargetHours, 0);
  assert.deepEqual(old.settings.reminder.days, [1, 2, 3, 4, 5]);
});

test('salvataggio su storage e dati corrotti', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(store.load(storage), store.emptyState());
  const st = stateWith([{ start: '2026-11-17T08:00', end: '2026-11-17T12:00' }]);
  store.save(storage, st);
  assert.deepEqual(store.load(storage), st);
  mem.set(store.STORAGE_KEY, '{rotto');
  assert.deepEqual(store.load(storage), store.emptyState());
});

test('backup delle versioni precedenti: turni aperti scartati, assenze e campi vecchi ignorati', () => {
  const old = store.importBackup(JSON.stringify({
    version: 1,
    settings: { rate: 11, overtimePct: 25, festivePct: 30, nightPct: 15, vacationDaysPerYear: 20, longShiftHours: 10 },
    shifts: [
      { id: 'a', start: '2026-11-17T08:00', end: '2026-11-17T12:00', breakMin: 30, pauseStart: null, rate: 11, note: '' },
      { id: 'b', start: '2026-11-18T08:00', end: null, breakMin: 0, pauseStart: null, rate: 11, note: '' },
    ],
    absences: [{ id: 'x', date: '2026-11-19', type: 'ferie', hours: 8, paid: true, rate: 11, note: '' }],
    payments: [],
  }));
  assert.equal(old.shifts.length, 1);
  assert.deepEqual(Object.keys(old.shifts[0]).sort(), ['end', 'id', 'note', 'rate', 'start']);
  assert.deepEqual(Object.keys(old).sort(), ['payments', 'settings', 'shifts', 'version']);
  assert.deepEqual(Object.keys(old.settings).sort(), ['currency', 'dayHours', 'monthlyTargetHours', 'rate', 'reminder', 'startDate']);
  assert.equal(old.settings.rate, 11);
  assert.equal(daySummary(old, '2026-11-17').pay, 44);
});

test('giorni tra due date, anche a cavallo dell\'ora legale', () => {
  assert.equal(daysBetween('2026-11-17', '2026-11-17'), 0);
  assert.equal(daysBetween('2026-11-10', '2026-11-17'), 7);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);    // passaggio all'ora legale
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);    // ritorno all'ora solare
  assert.equal(daysBetween('2026-12-31', '2027-01-02'), 2);
  assert.equal(daysBetween('2026-11-17', '2026-11-10'), -7);
});

test('avviso di backup: dopo 7 giorni, si rimanda di 2, sparisce dopo il backup', () => {
  const empty = store.emptyState();
  const withData = stateWith([{ start: '2026-11-10T08:00', end: '2026-11-10T12:00' }]);
  let meta = backup.emptyMeta();
  assert.equal(backup.backupDue(meta, empty, '2026-11-30'), null);          // niente dati, niente da proteggere
  assert.equal(backup.noteData(meta, empty, '2026-11-10'), meta);           // e nulla da ricordare (stesso oggetto)
  meta = backup.noteData(meta, withData, '2026-11-10');                      // primi dati: si ricorda il giorno
  assert.equal(meta.since, '2026-11-10');
  assert.equal(backup.noteData(meta, withData, '2026-11-12'), meta);        // e non si sovrascrive
  assert.equal(backup.backupDue(meta, withData, '2026-11-16'), null);       // 6 giorni: ancora presto
  assert.deepEqual(backup.backupDue(meta, withData, '2026-11-17'), { days: 7, never: true });
  meta = backup.postpone(meta, '2026-11-17');                                 // «Più tardi»
  assert.equal(meta.snooze, '2026-11-19');
  assert.equal(backup.backupDue(meta, withData, '2026-11-18'), null);
  assert.deepEqual(backup.backupDue(meta, withData, '2026-11-19'), { days: 9, never: true });
  meta = backup.markBackup(meta, '2026-11-19');                               // backup fatto: si riparte da lì
  assert.equal(meta.snooze, '');
  assert.equal(backup.backupDue(meta, withData, '2026-11-25'), null);
  assert.deepEqual(backup.backupDue(meta, withData, '2026-11-26'), { days: 7, never: false });
  assert.equal(backup.backupAge(meta, withData, '2026-11-01'), 0);          // orologio indietro: mai negativo
});

test('avviso di backup: testi, salvataggio e valori non validi', () => {
  assert.equal(backup.agoText(0), 'oggi');
  assert.equal(backup.agoText(1), 'ieri');
  assert.equal(backup.agoText(5), '5 giorni fa');
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(backup.loadMeta(storage), backup.emptyMeta());
  const meta = { last: '2026-11-17', since: '2026-11-01', snooze: '', install: '2026-11-20' };
  backup.saveMeta(storage, meta);
  assert.deepEqual(backup.loadMeta(storage), meta);
  mem.set(backup.BACKUP_KEY, '{"last":"ieri","since":5}');                    // date non valide: ignorate
  assert.deepEqual(backup.loadMeta(storage), backup.emptyMeta());
  mem.set(backup.BACKUP_KEY, 'non è json');
  assert.deepEqual(backup.loadMeta(storage), backup.emptyMeta());
  assert.doesNotThrow(() => backup.saveMeta({ setItem() { throw new Error('memoria piena'); } }, meta));
  // i dati dell'avviso stanno a parte: non finiscono nel file di backup né nei dati dell'app
  assert.doesNotMatch(store.exportBackup(store.emptyState()), /snooze|since|install/);
  assert.notEqual(backup.BACKUP_KEY, store.STORAGE_KEY);
});

test('guida per aggiungere l\'app alla Home: si rimanda di 3 giorni', () => {
  let meta = backup.emptyMeta();
  assert.equal(backup.installDue(meta, '2026-11-17'), true);
  meta = backup.postponeInstall(meta, '2026-11-17');
  assert.equal(meta.install, '2026-11-20');
  assert.equal(backup.installDue(meta, '2026-11-19'), false);
  assert.equal(backup.installDue(meta, '2026-11-20'), true);
});
