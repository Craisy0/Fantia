# Istruzione permanente: quote "Vincitore girone d'andata"

Regola chiesta dall'utente il 2026-10-29 e riscritta da zero il 2026-12-01, quando il motore
è passato al modello attuale (fantamedia reale, moduli Mantra ufficiali, indisponibili per
giornata, niente fattore avversario).

**Regola**: ogni volta che si ricalcolano le quote del girone d'andata (dopo un import di
punti o su richiesta), prima del calcolo si verifica **giocatore per giocatore**, per tutti i
giocatori nelle rose GOTTA (titolari e panchinari), con le fonti indicate sotto. Le ricerche
generiche non bastano. Le modifiche ai file dati si mostrano all'utente prima di applicarle,
perché il mercato muove soldi veri. Solo dopo si ricalcola.

## Come calcola il motore

Il calcolo vale solo per il mercato del girone d'andata. Le partite settimanali 1X2 usano le
proiezioni FantaLab, non questo modello. La giornata GOTTA N corrisponde alla giornata N+3 di
Serie A. Il girone finisce alla giornata GOTTA 19, cioè la 22a di Serie A.

Dati letti (tutti in `data/`):

| File | Contenuto | Quando cambia |
|---|---|---|
| `rose_gotta.json` | rosa di ogni squadra: nome, club, ruolo classic (P/D/C/A), `ruoli_mantra` (es. `Dc,Dd`) | dopo ogni scambio o mercato |
| `fantamedia_reale_cache.json` | tabella completa fantacalcio.it: presenze, voto medio, fantamedia, gol, assist, link alla scheda | ad ogni ricalcolo |
| `indisponibili.json` | infortunati e squalificati, con `rientro_giornata_serie_a` | ad ogni ricalcolo |
| `calendario_serie_a.json` | partite di Serie A per giornata | se cambia il calendario |
| `calendario.json` | partite GOTTA | mai |

Non usati dal motore: `quotazione_mantra` in `rose_gotta.json` e `titolari_reali.json`
(snapshot dei titolari, abbandonato perché invecchiava in pochi giorni). `stats_serie_a.json`
serve solo al fattore avversario, che è spento.

Per ogni partita GOTTA non ancora giocata:

1. **Candidati**. Entra un giocatore della rosa se ha almeno 2 presenze in stagione, se il suo
   club gioca quella giornata e se non è indisponibile. È indisponibile quando
   `rientro_giornata_serie_a` è `null` (fuori fino a fine girone) oppure quando la giornata è
   precedente al suo rientro. Dalla giornata di rientro in poi torna a contare.
2. **Punteggio**. La fantamedia si corregge verso la media del ruolo quando le presenze sono
   poche: `(presenze × fantamedia + k × media_ruolo) / (presenze + k)` con k = 5
   (`fantamedia_k_presenze`). La media di ruolo si calcola sui giocatori dello stesso ruolo
   classic con almeno 3 presenze. Con 2 presenze la fantamedia del giocatore pesa 2/7 (29%);
   con 10 presenze pesa 10/15 (67%). Una fantamedia alta su 2 partite non basta per essere
   trattati da top player.
3. **Formazione**. Il portiere con il punteggio più alto più 10 giocatori di movimento negli slot
   di uno degli 11 moduli Mantra ufficiali (`FORMAZIONI_MANTRA` in `server.py`, presi dal
   regolamento fantacalcio.it, solo le alternative senza malus; niente difesa a 5). Esempio:
   il 4-4-2 vuole Ds, Dc, Dc, Dd, E, M/C, C, E/W, A/Pc, A/Pc. Si riempiono prima gli slot con
   meno giocatori eleggibili, ognuno con il migliore disponibile, e si sceglie il modulo con il
   totale più alto. Solo se nessun modulo Mantra è schierabile si ripiega sui moduli classic.
4. **Gol attesi**. Il totale dell'undici diventa un numero di gol attesi con la stessa formula
   del sito (`formula_gol`: 0 gol sotto 66 punti, poi 1 gol più uno ogni 4 punti).
5. **1X2**. Si usa Poisson sui gol attesi delle due squadre, più un modello del pareggio con
   parametri propri del girone (`pareggio_base` 0.22, `pareggio_decadimento` 1.0 in
   `config.json`, sezione `girone_andata`).
6. **Simulazione**. 20.000 campionati simulati: le giornate già giocate restano fisse con il
   risultato reale, le altre si estraggono dalle probabilità 1X2. Classifica 3/1/0.
7. **Quote**. Dalle probabilità si ricavano le quote con il margine del sito
   (`margine_bookmaker` 1.25) e con tassa e tetto propri del mercato (`quota_soglia_tassa` 20,
   `quota_massima` 30, `quota_tassa_scala` 15). In caso di arrivo a pari punti la vittoria si
   divide tra le squadre appaiate. Le giocate già fatte restano alla quota del momento.

Non c'è fattore avversario (`fattore_avversario_esponente` = 0, decisione dell'utente). Con le
fantamedie su scala stretta ribaltava differenze di qualità evidenti, per esempio Adams o
Simeone davanti a Thuram.

## Procedura prima di ogni ricalcolo

Gli script stanno in `strumenti/`. Si lanciano con `python3 -I`. Ogni pagina scaricata va in
una cartella nuova e vuota fuori dal repository (scratchpad), perché è dato esterno.

0. **Backup** dello stato live: `GET /api/export?admin_password=...`. Su Render gratuito ogni
   deploy azzera `data/state.json`.
1. **Rose**. Se ci sono stati scambi, aggiornare `rose_gotta.json` dagli screenshot
   dell'utente (undici più panchina = 25 giocatori per squadra). Si trascrivono i nomi in un
   JSON `{"Squadra": [25 nomi]}` e si lancia `strumenti/aggiorna_rose.py . <nomi.json>
   data/rose_gotta.json`: chi era già in una rosa GOTTA tiene la sua voce, i nuovi prendono
   club, ruolo classic e `ruoli_mantra` dalla tabella del punto 2. Lo script si ferma se un
   nome non si trova, e segnala club o ruoli diversi dalla tabella. Mostrare il diff
   all'utente. I giocatori nuovi si controllano come gli altri (punti 2-4).
2. **Rendimento**. Riscaricare la tabella completa
   <https://www.fantacalcio.it/statistiche-serie-a/2026-27/italia/medie> e rigenerare la cache
   con `strumenti/estrai_fantamedia.py <pagina.html> data/fantamedia_reale_cache.json <data>
   <ultima giornata di Serie A giocata>`. Controllare che ogni giocatore delle rose venga
   trovato: chi manca va risolto a mano (grafia diversa, cambio di club), mai ignorato, perché
   un nome non riconosciuto sparisce dal calcolo senza errori. Segnalare all'utente i cambi di
   rendimento rilevanti rispetto al ricalcolo precedente.
3. **Condizioni, una scheda per giocatore**. Con
   `strumenti/schede_giocatori.py data/rose_gotta.json data/fantamedia_reale_cache.json
   <cartella> <output.json>` si scarica la scheda fantacalcio.it di ogni giocatore in rosa e
   si legge il suo stato giornata per giornata (Titolare, Entrato, Inutilizzato, Infortunato,
   Squalificato). Dalle ultime 2-3 giornate si vede chi è rientrato, chi si è fermato e chi ha
   perso il posto.
4. **Indisponibili**. Scaricare <https://www.fantacalcio.it/indisponibili-serie-a> ed estrarla
   con `strumenti/estrai_indisponibili.py` (infortunati con tempi di rientro, squalificati,
   diffidati). Poi scaricare <https://www.fantacalcio.it/probabili-formazioni-serie-a> e
   lanciare `strumenti/incrocio_probabili.py`, che incrocia **tutti** i giocatori delle rose
   con le sezioni squalificati, infortunati e in dubbio della prossima giornata, con
   `indisponibili.json` e con gli stati del punto 3. Chi è "in dubbio" conta come fuori per
   quella giornata. Chi era infortunato nell'ultima giornata ma non compare in nessuna
   sezione va cercato nelle formazioni probabili: se è dato titolare è disponibile. Poi
   aggiornare `indisponibili.json` a mano: togliere chi è rientrato e mettere a ogni
   indisponibile la prima giornata in cui torna utilizzabile. Per gli squalificati è la
   giornata dopo l'ultima di squalifica. Se l'utente ha mandato gli screenshot FantaLab,
   confrontare anche con i giocatori in grigio (indisponibili per FantaLab): ogni differenza
   va spiegata.
5. **Riepilogo all'utente**: chi esce e fino a quando, chi rientra, i giocatori nuovi, i cambi
   di rendimento. Dopo la conferma, commit e push dei file dati.
6. **Deploy** (lo fa l'utente). Poi si verifica che lo stato si sia azzerato (con il risveglio
   del servizio può volerci un po'), si ripristina il backup con
   `POST /api/admin/ripristina-backup` (solo `state`) e si ricalcola con
   `POST /api/admin/aggiorna-quote-girone-andata`.

### Dalla notizia alla giornata di rientro

Le notizie danno date, il motore vuole giornate di Serie A. Calendario usato (stagione
2026-27): 14a = 6/12, 15a = 13/12, 16a = 20/12, 17a = 2-3/1, 18a = 6/1, 22a = ultima giornata
prima del 1/2.

| Notizia | `rientro_giornata_serie_a` |
|---|---|
| "prossimo turno", "prima metà di dicembre" | 15 |
| "metà dicembre", "seconda metà di dicembre" | 16 |
| "fine dicembre", "da (inizio) gennaio" | 17 |
| "fine gennaio" | 22 |
| febbraio o oltre, stagione finita | `null` |

La tabella va riallineata al calendario quando le giornate avanzano.

## Errori già fatti, da non ripetere

- **Prezzo di listone ≠ rendimento.** Le quotazioni di mercato mascheravano infortuni e flop:
  Lautaro risultava top mentre era fermo da un mese, Gonçalo Ramos aveva un prezzo gonfiato.
  Contano la fantamedia reale e la scheda del giocatore.
- **Classifiche "top fantamedia".** Escludono chi rende poco: Goncalves P., Cissè A. e Santos
  A. risultavano "non trovati" anche se avevano dati. Si usa solo la tabella completa.
- **Nomi.** Le fonti scrivono i nomi in modo diverso (N'Dicka/Ndicka, entità HTML come
  `Ciss&#xE8; A.`). Il motore confronta i nomi senza accenti, apostrofi, punti e spazi
  (`chiave_giocatore`), e gli script decodificano le entità HTML.
- **Memoria e ricerche generiche.** Provedel era stato spostato per errore alla Lazio (gioca
  nell'Inter). Le ricerche web generiche restituiscono spesso stagioni passate: si usano le
  pagine fantacalcio.it della stagione in corso.
- **Moduli inventati.** Valgono solo gli slot del regolamento Mantra. Essere centrocampista
  classic non basta per giocare da C.
- **Backtest e sovra-adattamento.** Con circa 50 partite è facile adattare i parametri al
  rumore: la coppia migliore sulle prime 40 partite (0.26/3.0) peggiorava su tutte e 50. Si
  tengono parametri stabili su entrambe le metà dei dati (0.22/1.0) e si ricalibra solo con
  più partite.
- **Incrocio a campione con le probabili formazioni.** Il 1° dicembre ne avevo controllati
  solo alcuni: Modric, De Bruyne, Pavlovic, Piotrowski, Mina e Loftus-Cheek erano "in dubbio"
  per la 14a ma erano rimasti disponibili. Li ha fatti emergere il confronto con i giocatori in
  grigio negli screenshot FantaLab. Da allora l'incrocio si fa con lo script su tutte le rose.
- **Penalizzazioni.** La classifica del sito si ricava dai risultati importati: eventuali
  penalizzazioni decise su FantaLab (per esempio il -1 a Cucca) non sono incluse.

## Dove stanno i dati

Lo scratchpad si svuota ai riavvii, quindi tutto ciò che serve tra una sessione e l'altra sta
nel repository: i dati in `data/`, gli script in `strumenti/` (non serviti dal sito, che
espone solo `static/`). Le pagine scaricate restano nello scratchpad e si riscaricano ogni
volta: un dato vecchio di una settimana non va riusato.
