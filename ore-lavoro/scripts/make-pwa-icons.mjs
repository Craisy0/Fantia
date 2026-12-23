// Disegna le icone dell'app per la Home (pwa/icons/*.png) a partire da pwa/icon.svg, con il Chromium di Playwright.
// Uso: npm run pwa-icons   (le icone sono già nel repository: serve solo se si cambia il disegno)
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../pwa/icon.svg', import.meta.url), 'utf8');
const out = new URL('../pwa/icons/', import.meta.url);
mkdirSync(out, { recursive: true });

// [file, lato in pixel, scala del disegno]. Quella "maskable" ha più margine: Android la ritaglia in una forma a scelta.
const jobs = [
  ['apple-touch-icon.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.9],
];

const browser = await chromium.launch();
for (const [file, size, scale] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg.replace('scale(1)', `scale(${scale})`)}`);
  await page.screenshot({ path: new URL(file, out).pathname, omitBackground: false });
  await page.close();
  console.log(`pwa/icons/${file} (${size}x${size})`);
}
await browser.close();
