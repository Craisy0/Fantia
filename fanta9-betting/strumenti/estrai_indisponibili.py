"""Estrae dalla pagina fantacalcio.it/indisponibili-serie-a, club per club, gli infortunati
(con descrizione e tempi di rientro), gli squalificati e i diffidati.
Uso: python3 -I strumenti/estrai_indisponibili.py <indisp.html> <output.json>"""
import html
import json
import re
import sys

CLUB = {'Atalanta': 'ATA', 'Bologna': 'BOL', 'Cagliari': 'CAG', 'Como': 'COM', 'Fiorentina': 'FIO',
        'Frosinone': 'FRO', 'Genoa': 'GEN', 'Inter': 'INT', 'Juventus': 'JUV', 'Lazio': 'LAZ',
        'Lecce': 'LEC', 'Milan': 'MIL', 'Monza': 'MON', 'Napoli': 'NAP', 'Parma': 'PAR', 'Roma': 'ROM',
        'Sassuolo': 'SAS', 'Torino': 'TOR', 'Udinese': 'UDI', 'Venezia': 'VEN'}

c = open(sys.argv[1], encoding='utf-8').read()
testo = re.sub(r'<script.*?</script>', ' ', c, flags=re.S)
testo = re.sub(r'<style.*?</style>', ' ', testo, flags=re.S)
testo = html.unescape(re.sub(r'<[^>]+>', '\n', testo))
righe = [r.strip() for r in testo.split('\n') if r.strip()]

inizi = [i for i in range(len(righe) - 1) if righe[i] in CLUB and righe[i + 1] == 'Infortunati']
risultato = []
for n, i in enumerate(inizi):
    club = CLUB[righe[i]]
    fine = inizi[n + 1] if n + 1 < len(inizi) else min(len(righe), i + 40)
    blocco = righe[i + 1:fine]
    sezione = None
    corrente = None
    for r in blocco:
        if r in ('Infortunati', 'Squalificati', 'Diffidati'):
            sezione = r
            corrente = None
            continue
        if r == 'Nessuno':
            continue
        if sezione == 'Diffidati' and len(r) > 30:
            break  # fine dei contenuti della pagina dopo l'ultimo club
        # nome: riga corta di poche parole (anche con iniziale puntata, es. "Santos A.");
        # descrizione: frase lunga
        breve = len(r) <= 25 and r.count(' ') <= 3
        if breve:
            corrente = {'club': club, 'nome': r, 'tipo': sezione, 'descrizione': ''}
            risultato.append(corrente)
        elif corrente is not None:
            corrente['descrizione'] = (corrente['descrizione'] + ' ' + r).strip()

json.dump(risultato, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('club trovati:', len(inizi), '| voci:', len(risultato),
      '| infortunati:', sum(x['tipo'] == 'Infortunati' for x in risultato),
      '| squalificati:', sum(x['tipo'] == 'Squalificati' for x in risultato),
      '| diffidati:', sum(x['tipo'] == 'Diffidati' for x in risultato))
