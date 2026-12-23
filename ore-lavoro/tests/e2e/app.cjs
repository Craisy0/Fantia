// Prova nel browser con schermo da telefono: timbratura manuale, calendario, riepilogo, grafico, impostazioni,
// backup e ripristino, dati delle versioni precedenti. Gira in tema chiaro e scuro con l'orologio bloccato al 17/11/2026.
// Uso: npm run e2e   (richiede Chromium di Playwright: npx playwright install chromium)
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = path.join(__dirname, 'out') + '/';
fs.mkdirSync(S, { recursive: true });
const URL = process.env.URL || 'file://' + path.resolve(__dirname, '../../dist/prova.html');

async function main(scheme) {
  const browser = await chromium.launch();
  const mk = async (init, opts = {}) => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: scheme, ...opts });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
    await page.clock.install({ time: new Date('2026-11-17T08:00:00') });
    await page.addInitScript('navigator.canShare = undefined; navigator.share = undefined;');   // di base niente condivisione file: si prova la copia
    if (init) await page.addInitScript(init);
    await page.goto(URL);
    return page;
  };
  const page = await mk();
  const text = (sel) => page.locator(sel).innerText();
  const fill = (name, v) => page.fill(`dialog [name=${name}]`, v);

  // Oggi: niente cronometro, niente pause
  let body = await text('#view');
  assert.match(body, /Nessun turno oggi/);
  assert.equal(await page.locator('[data-action=clock-in],[data-action=pause-start]').count(), 0);

  // Oggi: un solo pulsante per aggiungere un turno (quello grande in alto)
  assert.equal(await page.locator('[data-action=add-shift]').count(), 1);
  assert.doesNotMatch(await text('.card >> nth=0'), /\+ Turno/);
  // Il font incluso nell'app è caricato davvero
  assert.equal(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Inter'); }), true);

  // Turno manuale: niente tariffa, pausa o altro nel modulo
  await page.click('[data-action=add-shift] >> nth=0');
  assert.equal(await page.locator('dialog [name=rate], dialog [name=break]').count(), 0);
  await fill('start', '09:00'); await fill('end', '17:00');
  await page.click('dialog [type=submit]');
  body = await text('#view');
  assert.match(body, /8h 00m/); assert.match(body, /80,00/);
  await page.click('[data-action=add-shift] >> nth=0');
  await fill('start', '16:00'); await fill('end', '18:00');
  await page.click('dialog [type=submit]');
  assert.match(await text('dialog .error'), /sovrappone/);
  await fill('start', '22:00'); await fill('end', '02:00'); await fill('note', 'extra <b>bar</b>');
  await page.click('dialog [type=submit]');
  body = await text('#view');
  assert.match(body, /22:00 – 02:00/); assert.match(body, /extra <b>bar<\/b>/);
  assert.match(body, /12h 00m/); assert.match(body, /120,00/);   // 12 ore x 10 €, nessuna maggiorazione
  assert.doesNotMatch(body, /notte|straord|pausa|Entra|Esci|Assenza/i);
  assert.equal(await page.locator('[data-action=add-absence]').count(), 0);
  await page.screenshot({ path: S + '1-oggi.png', fullPage: true });

  // Modifica di un turno
  await page.click('.row >> nth=1');
  await fill('end', '01:00');
  await page.click('dialog [type=submit]');
  assert.match(await text('.row >> nth=1'), /3h 00m/);

  // Calendario: nessuna assenza, domeniche e festivi in rosso
  await page.click('[data-tab=calendario]');
  await page.click('[data-day="2026-11-17"]');
  body = await text('#view');
  assert.doesNotMatch(body, /Assenza|Ferie|Permesso|Malattia/);
  assert.equal(await page.locator('.cell .dot, .legend').count(), 0);
  await page.screenshot({ path: S + '3-calendario.png', fullPage: true });
  await page.click('[data-step="1"]');
  assert.match(await text('.month-nav h1'), /dicembre 2026/i);
  assert.equal(await page.locator('.cell.festive').count(), 7);
  await page.click('[data-step="-1"]');

  // Riepilogo
  await page.click('[data-tab=riepilogo]');
  await page.click('[data-action=add-payment]');
  await fill('amount', '100');
  await page.click('dialog [type=submit]');
  // Dopo un nuovo pagamento l'app propone un backup, senza obbligo
  assert.match(await text('#confirm'), /Salvare un backup\?/);
  await page.click('[data-box=close]');
  assert.equal(await page.locator('#confirm[open]').count(), 0);
  body = await text('#view');
  assert.match(body, /11h 00m/); assert.match(body, /110,00/); assert.match(body, /10,00/);  // 110 maturati, 100 ricevuti
  assert.doesNotMatch(body, /Assenze|Ferie|Malattia|Permessi|notturne|festive|Straordinari/);
  // La linea del grafico segna le ore di una giornata: 6 di default
  assert.equal((await page.innerText('.mgrid')).trim(), '6 h');

  // Grafico mensile: toccando una colonna si legge il giorno
  assert.equal(await page.locator('.mcol').count(), 30);
  const cb0 = await page.locator('.mchart').boundingBox();
  const at = (n) => cb0.x + cb0.width * ((n - 0.5) / 30);
  await page.mouse.click(at(17), cb0.y + 60);
  assert.match(await text('.readout'), /mar 17 nov/i); assert.match(await text('.readout'), /11h 00m/);
  await page.mouse.click(at(18), cb0.y + 60);
  assert.match(await text('.readout'), /0h 00m/);
  // tastiera: il cursore si sposta con le frecce e annuncia il giorno
  await page.focus('.mchart'); await page.keyboard.press('ArrowRight');
  assert.match(await text('.readout'), /19 nov/i);
  assert.match(await page.getAttribute('.mchart', 'aria-valuetext'), /19 nov/i);
  assert.equal(await page.getAttribute('.mchart', 'aria-valuenow'), '19');
  await page.keyboard.press('Home');
  assert.match(await text('.readout'), /1 nov/i);
  // Scorrendo il dito (mouse premuto) sul grafico la lettura segue il giorno
  const cb = await page.locator('.mchart').boundingBox();
  await page.mouse.move(cb.x + cb.width * (16.5 / 30), cb.y + 60);
  await page.mouse.down();
  assert.match(await text('.readout'), /17 nov/i);
  await page.mouse.move(cb.x + cb.width * (11.5 / 30), cb.y + 60, { steps: 5 });
  assert.match(await text('.readout'), /12 nov/i);
  await page.mouse.up();
  assert.equal(await page.locator('.mcol.sel').count(), 1);
  await page.screenshot({ path: S + '5-riepilogo.png', fullPage: true });

  // Impostazioni: nella sezione Paga resta solo la tariffa oraria
  await page.click('[data-tab=impostazioni]');
  const paga = await page.locator('.card', { hasText: 'Paga' }).first().innerText();
  assert.match(paga, /Tariffa oraria/);
  assert.doesNotMatch(paga, /Maggiorazione|Domenica|Fascia|Straord/);
  assert.equal(await page.locator('[data-setting]').evaluateAll((els) => els.map((e) => e.dataset.setting).sort().join(',')),
    'dayHours,monthlyTargetHours,rate,reminder.enabled,reminder.time,startDate');
  await page.fill('[data-setting=monthlyTargetHours]', '20'); await page.locator('[data-setting=monthlyTargetHours]').blur();
  await page.fill('[data-setting=rate]', '12.5'); await page.locator('[data-setting=rate]').blur();
  // Con turni già registrati a 10 €/h il cambio di tariffa chiede se ricalcolarli: qui si sceglie "solo i turni nuovi"
  assert.match(await text('#confirm'), /Applicare la nuova tariffa anche ai turni già registrati/);
  assert.match(await text('#confirm'), /da 10,00 € a 12,50 €/);
  await page.click('[data-answer=new]');
  await page.check('[data-setting="reminder.enabled"]');
  await page.click('[data-action=reminder-day][data-day="6"]');
  await page.screenshot({ path: S + '6-impostazioni.png', fullPage: true });
  // La tariffa nuova vale per i turni nuovi; quelli vecchi restano a 10 €/h
  await page.click('[data-tab=oggi]');
  await page.click('[data-action=add-shift] >> nth=0');
  await fill('day', '2026-11-18'); await fill('start', '08:00'); await fill('end', '10:00');
  await page.click('dialog [type=submit]');
  await page.click('[data-tab=riepilogo]');
  body = await text('#view');
  assert.match(body, /13h 00m/); assert.match(body, /135,00/);   // 110 + 2 ore x 12,5
  await page.click('[data-tab=calendario]');
  await page.click('[data-day="2026-11-18"]');
  await page.click('.row >> nth=0');
  await page.click('dialog [data-action=delete]'); await page.click('[data-answer=yes]');

  // Backup: esporta, cancella (annulla e conferma), ripristina, file non valido
  await page.click('[data-tab=impostazioni]');
  await page.click('[data-action=export]');
  const backup = await page.inputValue('#backup-text');
  assert.doesNotMatch(backup, /breakMin|overtime|longShift|pauseStart|absences|festivePct|nightPct|vacation/);
  await page.click('[data-box=close]');
  await page.click('[data-action=wipe]'); await page.click('[data-answer=no]');
  assert.match(await text('#view'), /2 turni e 1 pagamento/);
  await page.click('[data-action=wipe]'); await page.click('[data-answer=yes]');
  assert.match(await text('#view'), /0 turni e 0 pagamenti/);
  await page.click('[data-action=import]');
  await page.fill('#backup-text', backup);
  await page.click('[data-box=restore]'); await page.click('[data-answer=yes]');
  await page.waitForFunction(() => /2 turni e 1 pagamento/.test(document.body.innerText));
  assert.equal(await page.inputValue('[data-setting=rate]'), '12.5');
  await page.click('[data-action=import]');
  await page.fill('#backup-text', '{"a":1}');
  await page.click('[data-box=restore]');
  await page.waitForFunction(() => /non è un backup/.test(document.querySelector('#toast').innerText));

  // Eliminazione di un turno
  await page.click('[data-tab=calendario]');
  await page.click('[data-day="2026-11-17"]');
  await page.click('.row >> nth=1');
  await page.click('dialog [data-action=delete]'); await page.click('[data-answer=yes]');
  assert.equal(await page.locator('.row').count(), 1);
  assert.deepEqual(page.errors, []);

  // Cambio di tariffa: annulla / solo i nuovi / ricalcola i precedenti
  const simple = JSON.stringify({ version: 1, settings: { rate: 10, currency: '€', monthlyTargetHours: 0, reminder: { enabled: false, time: '18:00', days: [] } },
    shifts: [{ id: 'a', start: '2026-11-16T08:00', end: '2026-11-16T12:00', rate: 10, note: '' }, { id: 'b', start: '2026-11-17T08:00', end: '2026-11-17T12:00', rate: 10, note: '' }], payments: [] });
  const p3 = await mk(`if (!localStorage.getItem('ore-lavoro:v1')) localStorage.setItem('ore-lavoro:v1', ${JSON.stringify(simple)});`);
  const monthPay = async () => { await p3.click('[data-tab=riepilogo]'); return (await p3.innerText('.hero')).replace(/\s+/g, ' '); };
  const setRate = async (v) => { await p3.click('[data-tab=impostazioni]'); await p3.fill('[data-setting=rate]', v); await p3.locator('[data-setting=rate]').blur(); };
  assert.match(await monthPay(), /80,00/);                                   // 8 h x 10 €
  await setRate('15');
  assert.match(await p3.innerText('#confirm'), /2 turni hanno una tariffa diversa/);
  assert.match(await p3.innerText('#confirm'), /da 80,00 € a 120,00 €/);
  await p3.click('[data-answer=no]');                                          // annulla: il campo torna a 10
  assert.equal(await p3.inputValue('[data-setting=rate]'), '10');
  assert.match(await monthPay(), /80,00/);
  await setRate('15'); await p3.click('[data-answer=new]');                  // solo i nuovi: i vecchi restano a 10
  assert.equal(await p3.inputValue('[data-setting=rate]'), '15');
  assert.match(await monthPay(), /80,00/);
  await setRate('20');                                                         // ora i due turni sono ancora a 10
  assert.match(await p3.innerText('#confirm'), /da 80,00 € a 160,00 €/);
  await p3.click('[data-answer=all]');                                         // ricalcola tutti a 20 €/h
  assert.match(await p3.innerText('#toast'), /Tariffa applicata a 2 turni/);
  assert.match(await monthPay(), /160,00/);
  await p3.click('[data-tab=impostazioni]');                                   // stessa tariffa di nuovo: nessuna finestra
  await p3.fill('[data-setting=rate]', '20'); await p3.locator('[data-setting=rate]').blur();
  assert.equal(await p3.locator('#confirm[open]').count(), 0);
  assert.deepEqual(p3.errors, []);

  // Mese di conteggio: dal 12 al 11 (obiettivo ore, saldo ore, riepilogo, grafico, saldo paga)
  const dated = JSON.stringify({ version: 1, settings: { rate: 10, currency: '€', monthlyTargetHours: 20, startDate: '', reminder: { enabled: false, time: '18:00', days: [] } },
    shifts: ['2026-11-05', '2026-11-13', '2026-12-05', '2026-12-13'].map((d) => ({ id: 'd' + d, start: `${d}T08:00`, end: `${d}T12:00`, rate: 10, note: '' })),
    payments: [{ id: 'p', date: '2026-12-14', amount: 50, note: '' }] });
  const p4 = await mk(`if (!localStorage.getItem('ore-lavoro:v1')) localStorage.setItem('ore-lavoro:v1', ${JSON.stringify(dated)});`);
  const rie = async () => { await p4.click('[data-tab=riepilogo]'); await p4.waitForTimeout(50); return (await p4.innerText('#view')).replace(/\s+/g, ' '); };
  const setStart = async (v) => { await p4.click('[data-tab=impostazioni]'); await p4.fill('[data-setting=startDate]', v); await p4.locator('[data-setting=startDate]').blur(); };
  let t = await rie();                                                          // senza data: mese di calendario
  assert.match(t, /Novembre 2026/); assert.match(t, /Guadagno del mese/); assert.match(t, /8h 00m lavorate/);   // 5 e 13 nov
  await setStart('2026-11-12');                                                // il mese di conteggio parte il 12
  assert.match(await p4.innerText('#view'), /Periodo attuale: 12 nov – 11 dic 2026/);
  t = await rie();
  assert.match(t, /12 nov – 11 dic 2026/); assert.match(t, /Guadagno del periodo/);
  assert.match(t, /8h 00m lavorate/);                                          // 13 nov + 5 dic
  assert.match(t, /80,00 €/);
  assert.match(t, /Saldo ore/); assert.doesNotMatch(t, /Saldo ore dal/); assert.match(t, /-12h 00m/); assert.match(t, /40%/);   // 8 h su 20
  assert.match(t, /Saldo paga dal 12 nov 2026/); assert.match(t, /Da incassare 70,00 €/);             // 3 turni dal 12 nov = 12 h = 120 − 50 (il turno del 5 nov non conta)
  assert.equal(await p4.locator('.mcol').count(), 30);                         // 30 giorni dal 12 nov all'11 dic
  assert.equal(await p4.locator('.mticks span').first().innerText(), '12');
  assert.match(await p4.innerText('.readout'), /17 nov/i);                     // oggi (17 nov) è dentro il periodo
  await p4.click('[data-action=period][data-step="1"]');                       // periodo dopo: 12 dic – 11 gen
  t = (await p4.innerText('#view')).replace(/\s+/g, ' ');
  assert.match(t, /12 dic 2026 – 11 gen 2027/); assert.match(t, /4h 00m lavorate/); assert.match(t, /-16h 00m/);
  assert.match(t, /Pagamenti del periodo 50,00 €/);
  await p4.click('[data-action=period][data-step="-1"]'); await p4.click('[data-action=period][data-step="-1"]');   // 12 ott – 11 nov
  t = (await p4.innerText('#view')).replace(/\s+/g, ' ');
  assert.match(t, /12 ott – 11 nov 2026/); assert.match(t, /Prima dell'inizio del conteggio/);
  assert.match(t, /4h 00m lavorate/);                                          // il turno del 5 nov si vede ma non conta nel saldo
  await p4.click('[data-tab=oggi]');                                           // Oggi segue il periodo in corso
  assert.match(await p4.innerText('.card >> nth=2'), /12 nov – 11 dic 2026/);
  await p4.click('[data-tab=impostazioni]'); await p4.click('[data-action=start-clear]');   // torna ai mesi di calendario
  assert.equal(await p4.inputValue('[data-setting=startDate]'), '');
  assert.equal(await p4.locator('[data-action=start-clear]').isDisabled(), true);
  t = await rie(); assert.match(t, /Novembre 2026/); assert.doesNotMatch(t, /Prima dell'inizio/);
  assert.deepEqual(p4.errors, []);

  // Ore di una giornata: linea del grafico, anello di Oggi e colori del calendario seguono l'impostazione
  const p5 = await mk(`if (!localStorage.getItem('ore-lavoro:v1')) localStorage.setItem('ore-lavoro:v1', ${JSON.stringify(simple)});`);
  assert.match(await p5.getAttribute('.dial', 'aria-label'), /su 6 ore/);   // 4 h su 6
  await p5.click('[data-tab=riepilogo]'); assert.equal((await p5.innerText('.mgrid')).trim(), '6 h');
  await p5.click('[data-tab=impostazioni]');
  assert.equal(await p5.inputValue('[data-setting=dayHours]'), '6');
  await p5.fill('[data-setting=dayHours]', '0'); await p5.locator('[data-setting=dayHours]').blur();        // fuori scala: rifiutato
  assert.match(await p5.innerText('#toast'), /tra 0,5 e 24 ore/);
  assert.equal(await p5.inputValue('[data-setting=dayHours]'), '6');
  await p5.fill('[data-setting=dayHours]', '7.5'); await p5.locator('[data-setting=dayHours]').blur();
  await p5.click('[data-tab=riepilogo]'); assert.equal((await p5.innerText('.mgrid')).trim(), '7,5 h');
  await p5.click('[data-tab=oggi]'); assert.match(await p5.getAttribute('.dial', 'aria-label'), /su 7,5 ore/);
  assert.deepEqual(p5.errors, []);

  // Dati salvati dalle versioni precedenti: turno aperto scartato, assenze e campi vecchi ignorati
  const old = JSON.stringify({ version: 1,
    settings: { rate: 11, overtimePct: 25, festivePct: 30, nightPct: 15, vacationDaysPerYear: 20, longShiftHours: 10 },
    shifts: [
      { id: 'a', start: '2026-11-16T08:00', end: '2026-11-16T12:00', breakMin: 30, pauseStart: null, rate: 11, note: '' },
      { id: 'b', start: '2026-11-17T08:00', end: null, breakMin: 0, pauseStart: '2026-11-17T08:05', rate: 11, note: '' }],
    absences: [{ id: 'x', date: '2026-11-19', type: 'ferie', hours: 8, paid: true, rate: 11, note: '' }],
    payments: [] });
  const p2 = await mk(`if (!localStorage.getItem('ore-lavoro:v1')) localStorage.setItem('ore-lavoro:v1', ${JSON.stringify(old)});`);
  await p2.click('[data-tab=riepilogo]');
  const b2 = await p2.innerText('#view');
  assert.match(b2, /4h 00m/); assert.match(b2, /44,00/);           // 4 ore x 11 €, niente ferie pagate
  await p2.click('[data-tab=impostazioni]');
  assert.equal(await p2.inputValue('[data-setting=rate]'), '11');
  assert.match(await p2.innerText('#view'), /1 turno e 0 pagamenti/);
  assert.deepEqual(p2.errors, []);

  // Backup nella versione web: avviso dopo 7 giorni, «Più tardi», pannello di condivisione, copia, pagamento e ripristino
  const shareStub = `window.__shares = [];
    navigator.canShare = (d) => Boolean(d && d.files && d.files.length);
    navigator.share = async (d) => { const f = d.files[0]; window.__shares.push({ name: f.name, type: f.type, text: await f.text() }); };`;
  const abortStub = `navigator.canShare = () => true; navigator.share = async () => { throw new DOMException('chiuso', 'AbortError'); };`;
  // dati e un primo giorno con dati di 16 giorni prima di "oggi" (17/11): mai salvato un backup
  const aged = (extra = '') => `if (!localStorage.getItem('ore-lavoro:v1')) { localStorage.setItem('ore-lavoro:v1', ${JSON.stringify(simple)}); localStorage.setItem('ore-lavoro:backup', '{"since":"2026-11-01"}'); } ${extra}`;
  const meta = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('ore-lavoro:backup') || '{}'));

  const fresh = await mk();                                                    // senza dati: nessun avviso
  assert.equal(await fresh.locator('.notice').count(), 0);
  const p6 = await mk(aged());
  assert.equal(await p6.locator('.notice').count(), 1);
  assert.match(await p6.innerText('.notice'), /Salva un backup[\s\S]*Non ne hai ancora salvato nessuno/);
  await p6.click('[data-action=backup-later]');                                  // «Più tardi»: nascosto per due giorni
  assert.equal(await p6.locator('.notice').count(), 0);
  assert.equal((await meta(p6)).snooze, '2026-11-19');
  await p6.reload();
  assert.equal(await p6.locator('.notice').count(), 0);
  assert.deepEqual(p6.errors, []);

  const p7 = await mk(aged(shareStub));                                         // condivisione riuscita
  await p7.click('.notice [data-action=export]');
  await p7.waitForFunction(() => window.__shares.length === 1);
  const shared = await p7.evaluate(() => window.__shares[0]);
  assert.equal(shared.name, 'ore-lavoro-2026-11-17.json'); assert.equal(shared.type, 'application/json');
  assert.equal(JSON.parse(shared.text).shifts.length, 2); assert.equal(JSON.parse(shared.text).app, 'ore-lavoro');
  assert.doesNotMatch(shared.text, /snooze|since|install/);                     // i dati degli avvisi restano fuori dal file
  assert.equal(await p7.locator('.notice').count(), 0);
  assert.match(await p7.innerText('#toast'), /Backup salvato/);
  assert.equal((await meta(p7)).last, '2026-11-17');
  await p7.click('[data-tab=impostazioni]');
  assert.match(await p7.innerText('#view'), /Ultimo backup: oggi \(17 nov 2026\)/);
  assert.equal(await p7.locator('[data-action=export]').innerText(), 'Salva backup');
  assert.deepEqual(p7.errors, []);

  const p8 = await mk(aged(abortStub));                                         // pannello chiuso senza salvare: non cambia nulla
  await p8.click('.notice [data-action=export]');
  await p8.waitForTimeout(150);
  assert.equal(await p8.locator('.notice').count(), 1);
  assert.equal(await p8.locator('#confirm[open]').count(), 0);
  assert.equal((await meta(p8)).last, undefined);
  assert.deepEqual(p8.errors, []);

  const p9 = await mk(aged(), { permissions: ['clipboard-read', 'clipboard-write'] });   // il browser non condivide file: testo da copiare
  await p9.click('.notice [data-action=export]');
  assert.match(await p9.inputValue('#backup-text'), /"app": "ore-lavoro"/);
  await p9.click('[data-box=copy]');
  await p9.waitForFunction(() => /Backup copiato/.test(document.querySelector('#toast').innerText));
  assert.equal((await meta(p9)).last, '2026-11-17');
  await p9.click('[data-box=close]');
  assert.equal(await p9.locator('.notice').count(), 0);
  assert.deepEqual(p9.errors, []);

  const p10 = await mk(aged(shareStub));                                        // dopo un pagamento, cancellazione e ripristino
  await p10.click('[data-tab=riepilogo]'); await p10.click('[data-action=add-payment]');
  await p10.fill('dialog [name=amount]', '50'); await p10.click('dialog [type=submit]');
  assert.match(await p10.innerText('#confirm'), /Salvare un backup\?/);
  await p10.click('[data-box=save]');
  await p10.waitForFunction(() => window.__shares.length === 1);
  assert.equal((await meta(p10)).last, '2026-11-17');
  await p10.click('[data-action=add-payment]'); await p10.fill('dialog [name=amount]', '20'); await p10.click('dialog [type=submit]');
  assert.equal(await p10.locator('#confirm[open]').count(), 0);                // già salvato oggi: non lo richiede
  await p10.click('[data-tab=impostazioni]');
  await p10.click('[data-action=wipe]'); await p10.click('[data-answer=yes]');
  assert.deepEqual(await meta(p10), { last: '', since: '', snooze: '', install: '' });   // si riparte da zero
  const kept = await p10.evaluate(() => window.__shares[0].text);
  await p10.click('[data-action=import]'); await p10.fill('#backup-text', kept);
  await p10.click('[data-box=restore]'); await p10.click('[data-answer=yes]');
  await p10.waitForFunction(() => /Ultimo backup: oggi/.test(document.body.innerText));
  assert.equal((await meta(p10)).last, '2026-11-17');                           // i dati coincidono con un file di backup
  assert.deepEqual(p10.errors, []);

  await browser.close();
  console.log(`E2E OK (${scheme})`);
}
(async () => { for (const scheme of ['light', 'dark']) await main(scheme); })()
  .catch((e) => { console.error('E2E FAIL', e.message); process.exit(1); });
