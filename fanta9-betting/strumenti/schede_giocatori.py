"""Scarica la scheda fantacalcio.it di ogni giocatore delle rose GOTTA ed estrae lo stato
giornata per giornata (Titolare/Entrato/Infortunato/Squalificato/Inutilizzato).
Uso: python3 -I strumenti/schede_giocatori.py data/rose_gotta.json data/fantamedia_reale_cache.json <dir_download> <output.json>
<dir_download> e' una cartella vuota a parte per le pagine scaricate (dato esterno); le pagine gia'
presenti li' non vengono riscaricate, quindi per un controllo nuovo usare una cartella nuova."""
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

rose_path, fcit_path, dl_dir, out_path = sys.argv[1:5]
rose = json.load(open(rose_path, encoding='utf-8'))
fcit = json.load(open(fcit_path, encoding='utf-8'))
if isinstance(fcit, dict):  # formato di data/fantamedia_reale_cache.json
    fcit = fcit['giocatori']


def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', s)


indice = {(r['squadra'], norm(r['nome'])): r for r in fcit}

giocatori = []
for squadra, lista in rose.items():
    if squadra.startswith('_'):
        continue
    for g in lista:
        r = indice.get((g['club'], norm(g['nome'])))
        giocatori.append({'squadra_gotta': squadra, 'nome': g['nome'], 'club': g['club'],
                          'ruolo': g['ruolo'], 'url': r['url'] if r else None,
                          'presenze': r['presenze'] if r else None,
                          'fantamedia': r['fantamedia'] if r else None})

STATO_RE = re.compile(r'content="Stato (\d+)&#xAA; Giornata di Seria A">\s*'
                      r'<meta itemprop="value" content="([^"]*)"')


def scarica(g):
    if not g['url']:
        g['errore'] = 'non trovato nella tabella fantacalcio.it'
        return g
    url = urllib.parse.quote(g['url'], safe=':/')
    cache = os.path.join(dl_dir, hashlib.sha1(url.encode()).hexdigest() + '.html')
    if os.path.exists(cache):
        c = open(cache, encoding='utf-8').read()
    else:
        for tentativo in range(3):
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
                with urllib.request.urlopen(req, timeout=60) as resp:
                    c = resp.read().decode('utf-8', 'replace')
                with open(cache, 'w', encoding='utf-8') as f:
                    f.write(c)
                break
            except Exception as e:  # noqa: BLE001 - riprova su qualunque errore di rete
                g['errore'] = f'download fallito: {e}'
                time.sleep(2 * (tentativo + 1))
        else:
            return g
    g.pop('errore', None)
    stati = [(int(n), s) for n, s in STATO_RE.findall(c) if not s.startswith('Partita non')]
    g['stati'] = stati
    return g


with ThreadPoolExecutor(max_workers=6) as ex:
    risultati = list(ex.map(scarica, giocatori))

json.dump(risultati, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
ok = sum(1 for g in risultati if g.get('stati'))
print(f'giocatori: {len(risultati)}, schede lette: {ok}, problemi: {len(risultati) - ok}')
for g in risultati:
    if not g.get('stati'):
        print('  PROBLEMA:', g['squadra_gotta'], g['nome'], g['club'], g.get('errore'))
