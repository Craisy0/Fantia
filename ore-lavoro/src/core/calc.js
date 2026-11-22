// Calcolo di ore, guadagni e saldi. Nessuna dipendenza dal DOM.
import { MIN, parseStamp, parseDay, dayOf, addDays, monthRange } from './time.js';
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

/** Primo giorno da contare per obiettivo e saldo paga: la data di inizio scelta, o l'inizio dei tempi. */
export const countFrom = (state) => state.settings.startDate || '0000-01-01';

/** Giorno del primo turno registrato (per impostare l'inizio del conteggio), o null. */
export function firstShiftDay(state) {
  return state.shifts.length ? dayOf(state.shifts.map((x) => x.start).sort()[0]) : null;
}

/**
 * Riepilogo del mese. Le ore e il guadagno del mese sono sempre tutti; obiettivo e saldo ore
 * contano solo dalla data di inizio. Nel mese della data l'obiettivo resta intero.
 */
export function monthSummary(state, ym) {
  const { from, to } = monthRange(ym);
  const sum = rangeSummary(state, from, to);
  const start = state.settings.startDate;
  const target = state.settings.monthlyTargetHours * 60;
  const beforeStart = Boolean(start) && to < start;                 // mese interamente prima della data
  const partial = Boolean(start) && start > from && start <= to;    // la data cade dentro il mese
  sum.targetMin = target;
  sum.beforeStart = beforeStart;
  sum.countedFrom = partial ? start : null;
  sum.countedMin = beforeStart ? 0 : partial ? rangeSummary(state, start, to).netMin : sum.netMin;
  sum.hoursBalanceMin = target > 0 && !beforeStart ? sum.countedMin - target : null;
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
