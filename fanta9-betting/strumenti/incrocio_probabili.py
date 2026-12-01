"""Incrocia le sezioni Squalificati/Infortunati/In dubbio delle probabili formazioni (fantacalcio.it)
con tutti i giocatori delle rose GOTTA, e con data/indisponibili.json e gli stati delle schede.
Uso: python3 -I strumenti/incrocio_probabili.py <probabili.html> data/rose_gotta.json data/indisponibili.json <stati.json>
<probabili.html> e' la pagina https://www.fantacalcio.it/probabili-formazioni-serie-a scaricata in una cartella
vuota a parte; <stati.json> e' l'output di strumenti/schede_giocatori.py. Stampa: chi delle rose e' tra
squalificati/infortunati/in dubbio della prossima giornata (con lo stato in data/indisponibili.json), chi e'
in lista ma non piu' citato (forse rientrato) e chi era infortunato/squalificato nell'ultima giornata ma non
compare da nessuna parte (va controllato a mano nelle formazioni probabili)."""
import html, json, re, sys, unicodedata
prob, rose_p, ind_p, stati_p = sys.argv[1:5]
def n(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); return re.sub(r'[^a-z0-9]', '', s)
c = open(prob, encoding='utf-8').read()
t = html.unescape(re.sub(r'<[^>]+>', '\n', re.sub(r'<script.*?</script>', ' ', c, flags=re.S)))
r = [x.strip() for x in t.split('\n') if x.strip()]
SEZ = {'Squalificati', 'Diffidati', 'Infortunati', 'In dubbio'}
FINE = {'Presentazione squadre', 'Dettaglio calciatori', 'Ballottaggi', 'Ultimo aggiornamento',
        'Probabili formazioni serie A per il Fantacalcio'}
voci = {}  # nome normalizzato -> [(sezione, descrizione)]
sez = None
i = 0
while i < len(r):
    x = r[i]
    if x in SEZ:
        sez = x; i += 1; continue
    if x in FINE or re.fullmatch(r'\d{1,2}', x):
        sez = None; i += 1; continue
    if sez and x != 'Nessun calciatore':
        if sez in ('Diffidati', 'Squalificati'):
            voci.setdefault(n(x), []).append((sez, '')); i += 1; continue
        desc = r[i + 1] if i + 1 < len(r) else ''
        voci.setdefault(n(x), []).append((sez, desc)); i += 2; continue
    i += 1
rose = json.load(open(rose_p, encoding='utf-8'))
ind = {n(g['nome']): g for g in json.load(open(ind_p, encoding='utf-8'))['giocatori']}
stati = {(g['squadra_gotta'], n(g['nome'])): g for g in json.load(open(stati_p, encoding='utf-8'))}
print('voci estratte dalle sezioni:', sum(len(v) for v in voci.values()))
print('\n== GIOCATORI IN ROSA NELLE SEZIONI DELLA 14a ==')
for sq, l in rose.items():
    if sq.startswith('_'): continue
    for g in l:
        k = n(g['nome'])
        for s, d in voci.get(k, []):
            if s == 'Diffidati': continue
            d = d or 'squalificato (vedi pagina indisponibili per le giornate)'
            nota = ind.get(k)
            st = stati.get((sq, k), {})
            print(f"{sq:7s} {g['nome']:18s} {g['club']} [{s}] {d[:110]}\n        lista: {('rientro ' + str(nota['rientro_giornata_serie_a'])) if nota else 'NON IN LISTA'} | pres {st.get('presenze')} | ultimi {[x for _, x in st.get('stati', [])[-3:]]}")
print('\n== IN LISTA INDISPONIBILI MA NON NELLE SEZIONI DELLA 14a (da ricontrollare) ==')
for sq, l in rose.items():
    if sq.startswith('_'): continue
    for g in l:
        k = n(g['nome'])
        if k in ind and not [s for s, _ in voci.get(k, []) if s != 'Diffidati']:
            st = stati.get((sq, k), {})
            print(f"{sq:7s} {g['nome']:18s} {g['club']} rientro {ind[k]['rientro_giornata_serie_a']} ({ind[k]['rientro_nota']}) | ultimi {[x for _, x in st.get('stati', [])[-3:]]}")
print('\n== INFORTUNATO/SQUALIFICATO NELLA 13a, NON IN LISTA E NON NELLE SEZIONI ==')
for sq, l in rose.items():
    if sq.startswith('_'): continue
    for g in l:
        k = n(g['nome']); st = stati.get((sq, k), {})
        ult = st.get('stati', [])[-1:] 
        if ult and ult[0][1] in ('Infortunato', 'Squalificato') and k not in ind and not [s for s, _ in voci.get(k, []) if s != 'Diffidati']:
            print(f"{sq:7s} {g['nome']:18s} {g['club']} ultimo={ult} pres {st.get('presenze')}")
