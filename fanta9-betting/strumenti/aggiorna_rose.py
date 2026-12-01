"""Costruisce la nuova data/rose_gotta.json dalle liste nomi degli screenshot: i giocatori gia'
presenti in qualche rosa GOTTA mantengono la loro voce, i nuovi la prendono dalla tabella
fantacalcio.it. Segnala club/ruoli che non coincidono con la tabella.
Uso: python3 -I strumenti/aggiorna_rose.py . <rose_screenshot.json> data/rose_gotta.json
<rose_screenshot.json>: {"Davide": ["Nome1", ...25 nomi], ...} con i nomi scritti come su FantaLab/fantacalcio.it
(undici + panchina di ogni squadra). Si ferma se un giocatore nuovo non si trova (o e' ambiguo) nella tabella:
in quel caso va aggiunto a mano. Dopo, mostrare all'utente `git diff data/rose_gotta.json`."""
import json, re, sys, unicodedata
from datetime import date
repo, src, dst = sys.argv[1:4]
def n(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); return re.sub(r'[^a-z0-9]', '', s)
ORD = ['Por', 'Ds', 'Dc', 'Dd', 'B', 'E', 'M', 'C', 'T', 'W', 'A', 'Pc']
MAP = {x.lower(): x for x in ORD}
def mantra(s):
    return ','.join(sorted((MAP[x] for x in s.split('|')), key=ORD.index))
vecchie = json.load(open(f'{repo}/data/rose_gotta.json', encoding='utf-8'))
cache = json.load(open(f'{repo}/data/fantamedia_reale_cache.json', encoding='utf-8'))['giocatori']
nuove = json.load(open(src, encoding='utf-8'))
voce = {}
for sq, l in vecchie.items():
    if sq.startswith('_'): continue
    for g in l: voce[n(g['nome'])] = g
tab = {}
for g in cache: tab.setdefault(n(g['nome']), []).append(g)
base = vecchie['_descrizione'].split(' Aggiornata il ')[0]
out = {'_descrizione': base + (
    f" Aggiornata il {date.today().isoformat()} dagli screenshot FantaLab dell'utente dopo gli scambi/svincoli: "
    "i giocatori nuovi prendono club e ruoli Mantra dalla tabella fantacalcio.it (data/fantamedia_reale_cache.json). "
    "quotazione/quotazione_mantra non sono piu' usate dal motore (null per i nuovi).")}
avvisi = []
for sq in vecchie:
    if sq.startswith('_'): continue
    lista = []
    for nome in nuove[sq]:
        t = tab.get(n(nome), [])
        if n(nome) in voce:
            g = dict(voce[n(nome)])
            if len(t) == 1 and (t[0]['squadra'] != g['club'] or set(mantra(t[0]['ruolo_mantra']).split(',')) != set(g['ruoli_mantra'].split(','))
                                or t[0]['ruolo_classic'].upper() != g['ruolo']):
                avvisi.append(f"{sq} {g['nome']}: rosa {g['club']} {g['ruolo']} {g['ruoli_mantra']} | tabella {t[0]['squadra']} {t[0]['ruolo_classic'].upper()} {mantra(t[0]['ruolo_mantra'])}")
        else:
            if len(t) != 1:
                raise SystemExit(f'{sq} {nome}: {len(t)} corrispondenze in tabella, va risolto a mano')
            t = t[0]
            g = {'nome': t['nome'], 'club': t['squadra'], 'ruolo': t['ruolo_classic'].upper(),
                 'ruoli_mantra': mantra(t['ruolo_mantra']), 'quotazione': None, 'quotazione_mantra': None}
        lista.append(g)
    # ordine: stesso ruolo P/D/C/A; dentro il ruolo i gia' presenti nella stessa squadra restano
    # nella posizione di prima, i nuovi vanno in coda (diff piu' leggibile)
    pos = {n(g['nome']): i for i, g in enumerate(vecchie[sq])}
    lista.sort(key=lambda g: ('PDCA'.index(g['ruolo']), pos.get(n(g['nome']), 1000)))
    assert len(lista) == 25, (sq, len(lista))
    out[sq] = lista
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(dst, 'a', encoding='utf-8').write('\n')
print('scritte', sum(len(v) for k, v in out.items() if not k.startswith('_')), 'voci')
print('club/ruoli diversi dalla tabella fantacalcio.it:', len(avvisi))
for a in avvisi: print('  ', a)
