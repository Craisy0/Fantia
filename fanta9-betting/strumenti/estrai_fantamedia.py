"""Estrae la tabella statistiche completa di fantacalcio.it (HTML statico, tutti i giocatori di
Serie A, non solo i migliori) e scrive data/fantamedia_reale_cache.json nel formato letto dal
motore del girone d'andata. Vedi PROCESSO_GIRONE_ANDATA.md.

Uso: python3 -I strumenti/estrai_fantamedia.py <pagina.html> <output.json> <scaricato_il AAAA-MM-GG> <giornata_serie_a_riferimento>
La pagina si scarica da FONTE_URL (va messa in una cartella vuota a parte, e' dato esterno)."""
import html as ihtml
import json
import re
import sys

FONTE_URL = 'https://www.fantacalcio.it/statistiche-serie-a/2026-27/italia/medie'

src, dst, scaricato_il, giornata_rif = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
content = open(src, encoding='utf-8').read()

row_re = re.compile(
    r'<tr class="player-row"\s*'
    r'data-index="\d+"\s*'
    r'data-penalties="[^"]*"\s*'
    r'data-filter-keywords="([^"]*)"\s*'
    r'data-filter-playeds="[^"]*"\s*'
    r'data-filter-team-id="[^"]*"\s*'
    r'data-filter-role-classic="([^"]*)"\s*'
    r'data-filter-role-mantra="([^"]*)">'
    r'.*?<a class="player-name player-link"\s*href="([^"]*)"'
    r'.*?player-team" data-col-key="sq">\s*([A-Z]+)\s*</td>'
    r'.*?player-match-playeds" data-col-key="pg">\s*(\d+)\s*</td>'
    r'.*?player-grade-avg" data-col-key="mv">\s*([\d,]+)\s*</td>'
    r'.*?player-fanta-grade-avg" data-col-key="mfv">\s*([\d,]+)\s*</td>'
    r'.*?player-scoreds" data-col-key="gol">\s*(\d+)\s*</td>'
    r'.*?player-assists" data-col-key="ass">\s*(\d+)\s*</td>',
    re.S,
)

rows = []
for m in row_re.finditer(content):
    nome, ruolo_c, ruolo_m, url, sq, pg, mv, mfv, gol, ass = m.groups()
    rows.append({
        'nome': ihtml.unescape(nome), 'ruolo_classic': ruolo_c, 'ruolo_mantra': ruolo_m,
        'squadra': sq, 'url': ihtml.unescape(url.strip()), 'presenze': int(pg),
        'voto_medio': float(mv.replace(',', '.')), 'fantamedia': float(mfv.replace(',', '.')),
        'gol': int(gol), 'assist': int(ass),
    })

if len(rows) < 400:
    raise SystemExit(f'solo {len(rows)} righe: la pagina e\' cambiata o incompleta, controllare a mano')

out = {
    '_descrizione': (
        f"Cache locale (versionata nel repo) delle statistiche reali di tutti i {len(rows)} giocatori di "
        f"Serie A 2026/27, scaricata da {FONTE_URL} (pagina statica, nessun login richiesto per leggerla "
        "- il tasto Scarica/Excel invece richiede login, non usarlo). Copertura TOTALE (non una classifica "
        "dei migliori: include anche chi ha fantamedia bassa o poche presenze), a differenza di fonti come "
        "fantacalcio.dev/fantamedia-migliore che escludono chi rende poco. Generata con "
        "strumenti/estrai_fantamedia.py; va riscaricata e rigenerata ad ogni ricalcolo del girone d'andata "
        "(vedi PROCESSO_GIRONE_ANDATA.md) perche' i numeri cambiano giornata per giornata."
    ),
    'fonte_url': FONTE_URL,
    'scaricato_il': scaricato_il,
    'giornata_serie_a_riferimento': giornata_rif,
    'giocatori': rows,
}
with open(dst, 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write('\n')
print('giocatori estratti:', len(rows), '| presenze massime:', max(r['presenze'] for r in rows))
