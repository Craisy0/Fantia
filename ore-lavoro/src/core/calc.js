// Calcolo di ore, guadagni e saldi. Nessuna dipendenza dal DOM.
import { MIN, parseStamp, parseDay, dayOf, addDays, addMonths, monthKey } from './time.js';
import { isFestive } from './holidays.js';

const round2 = (n) => Math.round(n * 100) / 100;

/** Minuti di un turno. */
export const shiftMinutes = (shift) => Math.max(0, (parseStamp(shift.end) - parseStamp(shift.start)) / MIN);

/**
 * Effetto di una nuova tariffa sui turni già registrati: quanti cambierebbero e il guadagno
 * complessivo di quei turni prima e dopo (con gli stessi arrotondamenti del riepilogo).
 */
export function rateImpact(state, rate) {
  let changed = 0;
  let before = 0;
  let after = 0;
  for (const s of state.shifts) {
    const hours = shiftMinutes(s) / 60;
    before += round2(hours * s.rate);
    after += round2(hours * rate);
    if (s.rate !== rate) changed += 1;
  }
  return { changed, before: round2(before), after: round2(after) };
}

/** Riepilogo di un giorno: ore per tariffa oraria del turno. */
export function daySummary(state, day) {
  const shifts = state.shifts.filter((x) => dayOf(x.start) === day)
    .sort((a, b) => a.start.localeCompare(b.start));
  const out = { day, festive: isFestive(day), netMin: 0, pay: 0, shifts: [] };
  for (const shift of shifts) {
    const net = shiftMinutes(shift);
    const pay = round2((net / 60) * shift.rate);
    out.shifts.push({ shift, net, pay });
    out.netMin += net;
    out.pay += pay;
  }
  out.pay = round2(out.pay);
  return out;
}

/** Totali su un intervallo di giorni, estremi inclusi. */
export function rangeSummary(state, from, to) {
  const days = new Set();
  for (const x of state.shifts) { const d = dayOf(x.start); if (d >= from && d <= to) days.add(d); }
  const tot = { from, to, netMin: 0, pay: 0, daysWorked: 0, shiftCount: 0, days: [] };
  for (const day of [...days].sort()) {
    const d = daySummary(state, day);
    tot.days.push(d);
    tot.netMin += d.netMin;
    tot.pay += d.pay;
    tot.shiftCount += d.shifts.length;
    tot.daysWorked += 1;
  }
  tot.pay = round2(tot.pay);
  return tot;
}

/** Primo giorno da contare per il saldo paga: la data di inizio scelta, o l'inizio dei tempi. */
export const countFrom = (state) => state.settings.startDate || '0000-01-01';

/** Giorno del mese in cui inizia ogni mese di conteggio: quello della data scelta, oppure 1 (mese di calendario). */
export const anchorDay = (state) => (state.settings.startDate ? Number(state.settings.startDate.slice(8, 10)) : 1);

/** Primo giorno del mese di conteggio che inizia nel mese `ym` (nei mesi più corti, l'ultimo giorno). */
function periodStartIn(ym, day) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${ym}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** Estremi del mese di conteggio che inizia nel mese `ym`: dal giorno di inizio al giorno prima del mese dopo. */
export function periodRange(state, ym) {
  const day = anchorDay(state);
  return { from: periodStartIn(ym, day), to: addDays(periodStartIn(addMonths(ym, 1), day), -1) };
}

/** Chiave (mese di inizio) del mese di conteggio che contiene il giorno. */
export function periodKeyOf(state, dayKey) {
  const ym = monthKey(dayKey);
  return dayKey >= periodStartIn(ym, anchorDay(state)) ? ym : addMonths(ym, -1);
}

/**
 * Riepilogo di un mese di conteggio (dal giorno scelto al giorno prima del mese dopo; senza data
 * scelta è il mese di calendario). L'obiettivo ore è quello mensile intero; i periodi che finiscono
 * prima della data di inizio non hanno obiettivo né saldo ore.
 */
export function periodSummary(state, ym) {
  const { from, to } = periodRange(state, ym);
  const sum = rangeSummary(state, from, to);
  const start = state.settings.startDate;
  const target = state.settings.monthlyTargetHours * 60;
  sum.targetMin = target;
  sum.beforeStart = Boolean(start) && to < start;
  sum.hoursBalanceMin = target > 0 && !sum.beforeStart ? sum.netMin - target : null;
  sum.payments = round2(state.payments.filter((p) => p.date >= from && p.date <= to)
    .reduce((t, p) => t + p.amount, 0));
  return sum;
}

export function weekSummary(state, monday) {
  return rangeSummary(state, monday, addDays(monday, 6));
}

/** Saldo paga: il maturato meno i pagamenti ricevuti, entrambi dalla data di inizio del conteggio. */
export function payBalance(state) {
  const from = countFrom(state);
  const earned = rangeSummary(state, from, '9999-12-31').pay;
  const paid = round2(state.payments.filter((p) => p.date >= from).reduce((t, p) => t + p.amount, 0));
  return { earned, paid, due: round2(earned - paid) };
}

export const weekdayIndex = (key) => (parseDay(key).getDay() + 6) % 7; // lunedì = 0
