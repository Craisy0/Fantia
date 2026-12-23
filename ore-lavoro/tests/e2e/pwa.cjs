// Prova della versione per la Home dell'iPhone (npm run pages): manifest, icone, avvisi, niente promemoria,
// funzionamento senza rete e aggiornamento del service worker. Si serve dist-pages/ sotto /Fantia/, come fa GitHub Pages
// (con la stessa cache di 10 minuti), e si usa il Chromium di Playwright con lo schermo e l'identità di un iPhone.
// Non è Safari: la prova su un iPhone vero resta necessaria.
// Uso: npm run e2e   (oppure: npm run pages && node tests/e2e/pwa.cjs)
const { chromium, devices } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../dist-pages');
const SITE = path.join(__dirname, 'out', 'site');          // copia modificabile, per provare l'aggiornamento
const BASE = '/Fantia/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const { defaultBrowserType, ...iphone } = devices['iPhone 13'];

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (!pathname.startsWith(BASE)) { res.writeHead(404); res.end('non trovato'); return; }
      let file = path.join(SITE, decodeURIComponent(pathname.slice(BASE.length)));
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!file.startsWith(SITE) || !fs.existsSync(file)) { res.writeHead(404); res.end('non trovato'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/** Riprova finché la condizione è vera (waitForFunction non aspetta le funzioni asincrone). */
async function until(check, what, ms = 8000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`tempo scaduto: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function violations(page, label) {
  await page.waitForTimeout(1300);          // axe misura i contrasti: prima si aspetta la fine della dissolvenza
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  for (const v of r.violations) console.log(`   ✗ ${label}: ${v.id} [${v.impact}] ${v.help} :: ${v.nodes[0].target.join(' ')}`);
  return r.violations.length;
}

async function run(browser, url, scheme) {
  const mk = async (init) => {
    const ctx = await browser.newContext({ ...iphone, locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: scheme });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
    if (init) await page.addInitScript(init);
    await page.goto(url);
    return { ctx, page };
  };
  const { ctx, page } = await mk();
  let bad = 0;

  // Manifest, icone e segnalazioni per iPhone, tutti con percorsi relativi (l'app sta in /Fantia/)
  const head = await page.evaluate(() => ({
    manifest: document.querySelector('link[rel=manifest]')?.href,
    touch: document.querySelector('link[rel=apple-touch-icon]')?.href,
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content,
    title: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content,
    bar: document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]')?.content,
    viewport: document.querySelector('meta[name=viewport]')?.content,
    lang: document.documentElement.lang,
  }));
  assert.equal(head.manifest, `${url}manifest.webmanifest`);
  assert.equal(head.touch, `${url}icons/apple-touch-icon.png`);
  assert.equal(head.capable, 'yes'); assert.equal(head.title, 'Ore Lavoro'); assert.equal(head.bar, 'default');
  assert.match(head.viewport, /viewport-fit=cover/); assert.equal(head.lang, 'it');
  const manifest = await (await ctx.request.get(head.manifest)).json();
  assert.equal(manifest.name, 'Ore Lavoro'); assert.equal(manifest.display, 'standalone');
  assert.equal(new URL(manifest.start_url, head.manifest).href, url);
  assert.equal(new URL(manifest.scope, head.manifest).href, url);
  assert.deepEqual(manifest.icons.map((i) => i.purpose || 'any'), ['any', 'any', 'maskable']);
  const png = async (href) => { const res = await ctx.request.get(href); assert.equal(res.status(), 200, href); return res.body(); };
  for (const icon of manifest.icons) {
    const b = await png(new URL(icon.src, head.manifest).href);
    assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, icon.sizes);
    assert.equal(b[25], 2, `${icon.src}: serve un PNG senza trasparenza`);   // iOS riempie di nero le parti trasparenti
  }
  const touch = await png(head.touch);
  assert.equal(touch.readUInt32BE(16), 180); assert.equal(touch.readUInt32BE(20), 180);

  // Il service worker prende in carico la cartella e mette in memoria ogni file dell'elenco
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope), url);
  const files = JSON.parse(fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8').match(/const FILES = (\[[\s\S]*?\]);/)[1]);
  const stored = () => page.evaluate(async () => { const k = await caches.keys(); return [k.length, k.length ? (await (await caches.open(k[0])).keys()).length : 0]; });
  await until(async () => (await stored()).join() === `1,${files.length}`, 'tutti i file in memoria');
  assert.match((await page.evaluate(() => caches.keys()))[0], /^ore-lavoro-[0-9a-f]{10}$/);

  // iPhone in una scheda di Safari: guida per aggiungere l'app alla Home. Nessun promemoria: sul web non funzionano.
  const guide = await page.innerText('.notice');
  assert.match(guide, /Aggiungi l'app alla Home/); assert.match(guide, /Aggiungi alla schermata Home/);
  assert.equal(await page.locator('.notice .steps li').count(), 3);
  bad += await violations(page, `Oggi con guida [${scheme}]`);
  await page.click('[data-tab=impostazioni]');
  assert.equal(await page.locator('[data-setting^="reminder"]').count(), 0);
  assert.doesNotMatch(await page.innerText('#view'), /Promemoria|notifiche/i);
  assert.match(await page.innerText('#view'), /Ultimo backup: nessuno su questo telefono\./);
  assert.equal(await page.locator('[data-action=export]').innerText(), 'Salva backup');
  bad += await violations(page, `Impostazioni [${scheme}]`);
  await page.click('[data-tab=oggi]');
  await page.click('[data-action=install-later]');                                  // «Non ora»: nascosta per qualche giorno
  assert.equal(await page.locator('.notice').count(), 0);
  await page.reload();
  assert.equal(await page.locator('.notice').count(), 0);

  // Senza rete: l'app si riapre, anche con parametri nell'indirizzo, e i dati ci sono
  await page.click('[data-action=add-shift]');
  await page.fill('dialog [name=start]', '09:00'); await page.fill('dialog [name=end]', '17:00');
  await page.click('dialog [type=submit]');
  assert.match(await page.innerText('#view'), /8h 00m/);
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller !== null), true);
  await ctx.setOffline(true);
  await page.reload();
  assert.match(await page.innerText('#view'), /8h 00m/);
  assert.equal(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Inter'); }), true);
  await page.goto(`${url}?aperta=dalla-home`);                                      // anche con parametri nell'indirizzo
  assert.match(await page.innerText('#view'), /8h 00m/);
  await page.goto(`${url}index.html`);
  assert.match(await page.innerText('#view'), /8h 00m/);
  await ctx.setOffline(false);

  // Aggiornamento: un nuovo sw.js sostituisce la memoria vecchia e porta i file nuovi (anche con la cache HTTP di 10 minuti)
  await page.goto(url);
  const before = (await page.evaluate(() => caches.keys()))[0];
  fs.appendFileSync(path.join(SITE, 'index.html'), '<!-- versione 2 -->');
  const sw = path.join(SITE, 'sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(before, 'ore-lavoro-prova2'));
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await until(async () => (await page.evaluate(() => caches.keys())).join() === 'ore-lavoro-prova2', 'la memoria nuova prende il posto della vecchia');
  assert.match(await page.evaluate(async () => (await caches.match('./index.html')).text()), /versione 2/);
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('ore-lavoro-prova2', before));   // ripristina per la prova successiva
  fs.writeFileSync(path.join(SITE, 'index.html'), fs.readFileSync(path.join(ROOT, 'index.html')));

  assert.deepEqual(page.errors, []);
  await ctx.close();

  // Aperta dall'icona sulla Home (standalone): niente guida
  const home = await mk('Object.defineProperty(navigator, "standalone", { value: true });');
  assert.equal(await home.page.locator('.notice').count(), 0);
  assert.deepEqual(home.page.errors, []);
  await home.ctx.close();

  console.log(`PWA OK (${scheme})`);
  return bad;
}

(async () => {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}${BASE}`;
  const browser = await chromium.launch();
  let bad = 0;
  try {
    for (const scheme of ['light', 'dark']) {
      fs.rmSync(SITE, { recursive: true, force: true });
      fs.cpSync(ROOT, SITE, { recursive: true });
      bad += await run(browser, url, scheme);
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (bad) { console.error(`PWA FAIL: ${bad} violazioni di accessibilità`); process.exit(1); }
})().catch((e) => { console.error('PWA FAIL', e.message); process.exit(1); });
