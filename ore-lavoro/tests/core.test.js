import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDuration, weekStart, monthRange, addMonths, parseStamp, addDays } from '../src/core/time.js';
import { easter, holidayName, isFestive } from '../src/core/holidays.js';
import { daySummary, monthSummary, weekSummary, payBalance, rateImpact, firstShiftDay } from '../src/core/calc.js';
import * as store from '../src/core/store.js';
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
  assert.equal(monthSummary(st, '2026-11').pay, 75);

  assert.equal(store.applyRateToShifts(st, 15), 2);
  assert.deepEqual(st.shifts.map((s) => s.rate), [15, 15, 15]);
  assert.equal(monthSummary(st, '2026-11').pay, 105);      // 7 h x 15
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

  const m = monthSummary(st, '2026-11');
  assert.equal(m.netMin, 720);
  assert.equal(m.daysWorked, 2);
  assert.equal(m.pay, 120);
  assert.equal(m.hoursBalanceMin, 720 - 1200);
  assert.equal(m.payments, 50);
  assert.equal(weekSummary(st, '2026-11-16').netMin, 720);
  assert.deepEqual(payBalance(st), { earned: 160, paid: 50, due: 110 });
  assert.equal(monthSummary(stateWith(), '2026-11').hoursBalanceMin, null);
});

test('data di inizio del conteggio: obiettivo ore e saldo paga', () => {
  const st = stateWith([
    { start: '2026-10-28T08:00', end: '2026-10-28T12:00' },   // ottobre: 4 h
    { start: '2026-11-02T08:00', end: '2026-11-02T16:00' },   // 8 h
    { start: '2026-11-16T08:00', end: '2026-11-16T14:00' },   // 6 h
    { start: '2026-11-20T08:00', end: '2026-11-20T12:00' },   // 4 h
  ], { monthlyTargetHours: 20 });
  store.savePayment(st, { date: '2026-10-30', amount: 30 });
  store.savePayment(st, { date: '2026-11-18', amount: 50 });

  // senza data tutto conta
  let m = monthSummary(st, '2026-11');
  assert.equal(m.countedMin, 18 * 60);
  assert.equal(m.hoursBalanceMin, -2 * 60);
  assert.equal(m.beforeStart, false);
  assert.deepEqual(payBalance(st), { earned: 220, paid: 80, due: 140 });

  // data a metà mese: si contano le ore e i soldi dal 16, l'obiettivo del mese resta intero
  st.settings.startDate = '2026-11-16';
  m = monthSummary(st, '2026-11');
  assert.equal(m.netMin, 18 * 60);                       // il riepilogo del mese resta completo
  assert.equal(m.pay, 180);
  assert.equal(m.countedMin, 10 * 60);
  assert.equal(m.countedFrom, '2026-11-16');
  assert.equal(m.hoursBalanceMin, -10 * 60);
  assert.deepEqual(payBalance(st), { earned: 100, paid: 50, due: 50 });   // il pagamento di ottobre non conta
  const oct = monthSummary(st, '2026-10');
  assert.equal(oct.beforeStart, true);
  assert.equal(oct.hoursBalanceMin, null);
  assert.equal(monthSummary(st, '2026-12').beforeStart, false);
  assert.equal(monthSummary(st, '2026-12').countedFrom, null);

  // data il primo del mese: nessun mese parziale
  st.settings.startDate = '2026-11-01';
  assert.equal(monthSummary(st, '2026-11').countedFrom, null);
  assert.equal(monthSummary(st, '2026-11').countedMin, 18 * 60);

  // data futura: ancora niente da contare
  st.settings.startDate = '2026-12-01';
  assert.deepEqual(payBalance(st), { earned: 0, paid: 0, due: 0 });
  assert.equal(monthSummary(st, '2026-11').beforeStart, true);
});

test('primo turno registrato e validazione della data di inizio', () => {
  assert.equal(firstShiftDay(stateWith()), null);
  const st = stateWith([{ start: '2026-11-20T08:00', end: '2026-11-20T12:00' }, { start: '2026-11-03T22:00', end: '2026-11-04T02:00' }]);
  assert.equal(firstShiftDay(st), '2026-11-03');
  const keep = store.importBackup(JSON.stringify({ version: 1, settings: { startDate: '2026-11-16' }, shifts: [] }));
  assert.equal(keep.settings.startDate, '2026-11-16');
  for (const bad of ['16/11/2026', 'domani', '2026-13', 5]) {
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
  assert.deepEqual(Object.keys(old.settings).sort(), ['currency', 'monthlyTargetHours', 'rate', 'reminder', 'startDate']);
  assert.equal(old.settings.rate, 11);
  assert.equal(daySummary(old, '2026-11-17').pay, 44);
});
