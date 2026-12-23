// Costruisce la versione web installabile (dist-pages/): l'app, il manifest, le icone e il service worker.
// Si pubblica sul ramo gh-pages (.github/workflows/ore-lavoro-pages.yml). L'APK Android non la usa.
// Uso: npm run pages
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = 'dist-pages';
process.env.VITE_PWA = '1';   // attiva nel codice le parti della versione web (senza rete, niente promemoria)
await build({ logLevel: 'warn', build: { outDir: OUT, emptyOutDir: true } });

// File per la Home. Tutti i percorsi sono relativi: l'app vive in una sottocartella (…github.io/Fantia/).
cpSync('pwa/manifest.webmanifest', `${OUT}/manifest.webmanifest`);
cpSync('pwa/icons', `${OUT}/icons`, { recursive: true });
writeFileSync(`${OUT}/.nojekyll`, '');

// Segnalazioni per iPhone nella pagina. Stile della barra di stato "default": segue chiaro e scuro del telefono.
const head = [
  '<link rel="manifest" href="./manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Ore Lavoro">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
].map((line) => `  ${line}\n`).join('');
const html = readFileSync(`${OUT}/index.html`, 'utf8');
if (!html.includes('</head>')) throw new Error('index.html senza </head>');
writeFileSync(`${OUT}/index.html`, html.replace('</head>', `${head}</head>`));

// Service worker: elenco di tutti i file e una versione che cambia quando cambia anche solo uno di essi.
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const files = walk(OUT)
  .map((p) => relative(OUT, p).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.startsWith('.'))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update('\0').update(readFileSync(join(OUT, f)));
const version = hash.digest('hex').slice(0, 10);
const urls = ['./', ...files.map((f) => `./${f}`)];
writeFileSync(`${OUT}/sw.js`, readFileSync('pwa/sw.template.js', 'utf8')
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(urls, null, 2)));

const kb = Math.round(files.reduce((n, f) => n + statSync(join(OUT, f)).size, 0) / 1024);
console.log(`${OUT}/ pronto: ${files.length} file, ${kb} KB, versione ${version}`);
