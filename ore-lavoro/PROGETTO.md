# Ore Lavoro — documento di progetto

App Android per conteggiare le ore lavorative di un lavoratore a **paga oraria / a chiamata**.

## 1. Ricerca

Funzioni ricorrenti nelle app del settore (WorkTrak, ShiftBuddy, Timesheet, Work Shift Calendar):
timbratura con pause, straordinari automatici con maggiorazioni, calendario, riepilogo paga,
promemoria di timbratura, uso offline, esportazione dati.

Scelte tecniche e motivazione:

| Scelta | Motivo |
|---|---|
| **Capacitor 8** (web app in guscio nativo Android) | Un solo codice, APK vero, accesso a notifiche e file. JDK 21 richiesto. |
| **Vite + JavaScript a moduli, senza framework** | App piccola: meno dipendenze, avvio rapido, facile da mantenere. |
| **Dati solo sul telefono** (`localStorage` del WebView) | Nessun server, nessun account, funziona offline. Il backup su file copre il cambio telefono. |
| **Logica di calcolo separata dall'interfaccia** | È la parte dove un errore costa soldi: deve essere testabile da sola. |
| **GitHub Actions** | Compila l'APK a ogni modifica, scaricabile senza avere Android Studio. |

## 2. Requisiti

Base: inserimento e modifica manuale dei turni (inizio e fine), storico, riepilogo
settimanale e mensile.

Richiesti: calcolo guadagni · promemoria · backup · calendario · saldo.
Tolti dopo le prove: cronometro, pause, straordinari, maggiorazioni, assenze (ferie, permessi, malattia).

Regole di calcolo:

- Un turno appartiene al giorno in cui **inizia** (anche se passa la mezzanotte).
- Ogni turno salva la **tariffa del momento**: cambiare tariffa non riscrive il passato.
- Paga di un turno = ore × tariffa oraria. Nessuna maggiorazione.
- Il turno nuovo prende la tariffa delle impostazioni, senza campo nel modulo; modificarlo non la cambia.
- Cambiando la tariffa, se ci sono turni già registrati con una tariffa diversa l'app chiede se ricalcolare anche quelli
  (mostrando quanti sono e il guadagno prima e dopo), o applicarla solo ai turni nuovi, o annullare.
- Domeniche e festività nazionali italiane sono solo segnate in rosso nel calendario.
- Saldo ore = ore lavorate − obiettivo mensile. Saldo paga = maturato − pagamenti ricevuti.
- **Mese di conteggio** (Impostazioni → "Primo giorno"): il giorno della data scelta è il primo giorno di ogni mese
  di conteggio, che va da quel giorno al giorno prima del mese dopo (es. dal 12 all'11; nei mesi più corti il
  periodo inizia l'ultimo giorno). Riepilogo (ore, guadagno, grafico, pagamenti), obiettivo ore e saldo ore
  seguono questo periodo e Oggi mostra il periodo in corso; il saldo paga conta dalla data in poi. I periodi che
  finiscono prima della data non hanno obiettivo né saldo; i loro turni restano visibili nelle ore. Senza data i
  mesi sono quelli di calendario. Il calendario resta a mesi di calendario.

## 3. Architettura

```
src/
  core/      logica pura, senza DOM (testata)
    time.js      date, durate, formattazione
    holidays.js  festività italiane
    calc.js      ore, guadagni, riepiloghi, saldi
    store.js     stato, validazione, backup/ripristino, migrazioni
    backup.js    avvisi di backup della versione web (giorni dall'ultimo backup, «Più tardi»)
  platform/  ponte verso Android (con ripiego per browser)
    env.js             dove gira l'app: Android, app per la Home (iPhone) o pagina web
    notifications.js   promemoria
    files.js           salvataggio/condivisione backup (pannello di condivisione nel browser)
    storage.js         richiesta di memoria persistente al browser
    offline.js         registrazione del service worker (solo versione per la Home)
  ui/        schermate: Oggi · Calendario · Riepilogo · Impostazioni
tests/       test della logica (node --test) e prove nel browser (e2e)
android/     progetto nativo generato da Capacitor
pwa/         manifest, icone e service worker della versione per iPhone (npm run pages)
```

## 4. Piano di lavoro

Ogni punto si chiude con una revisione (test o prova a schermo) prima di passare al successivo.

| # | Punto | Verifica |
|---|---|---|
| 1 | Ricerca e scelte tecniche | questo documento |
| 2 | Struttura progetto + strumenti di build | `npm run build` |
| 3 | Logica: tempo, festività, calcoli, saldi | test automatici |
| 4 | Archivio dati, backup e ripristino | test automatici |
| 5 | Schermata Oggi: totale del giorno, turni del giorno | prova nel browser |
| 6 | Calendario + dettaglio giorno | prova nel browser |
| 7 | Riepilogo: mese, guadagni, saldi, pagamenti | prova nel browser |
| 8 | Impostazioni, promemoria, backup | prova nel browser |
| 9 | Guscio Android + APK | compilazione APK |
| 10 | Compilazione automatica su GitHub | workflow |
| 11 | Revisione finale | test + prova completa |

## 4b. Linee grafiche

**Idea: il quadrante di un orologio.** Indaco = ore, verde acqua = paga (le due cose che l'app misura). Il
totale di oggi sta dentro un quadrante, e lo stesso segno ritorna nell'anello dell'obiettivo e nell'icona.

**Strumenti usati** (scelti dopo una ricerca su GitHub; gli strumenti di terzi sono stati letti e controllati
prima dell'uso):
- Skill di design installate in `.claude/skills/` (elenco, versioni e licenze in `.claude/skills/SOURCES.md`):
  `frontend-design` (Anthropic), `ui-ux-pro-max`, e alcune di Emil Kowalski (`mobile-native`, `emil-design-eng`,
  `break-ui`, ...). Non installate, di proposito: Impeccable e taste-skill (eseguono programmi o hook a ogni modifica).
- Pacchetti npm: **Radix Colors** (le palette, tradotte in `src/tokens.css` da `npm run tokens`), **Lucide**
  (icone, `npm run icons`), **Open Props** (ombre e curve di animazione), **Bricolage Grotesque** per titoli e numeri
  e **Inter** per il testo, **axe-core** + **Playwright** per la prova nel browser (`npm run e2e`).

**Scelte**
- **Sfondo**: grigio chiarissimo uniforme (`#f3f4f8`) con schede bianche, come nei primi test. Provati aloni
  colorati e grana, poi tolti su richiesta. Niente sfumature sulle schede.
- **Scheda principale**: l'unico punto audace di ogni schermata. In Oggi è un quadrante con tacche dei minuti e
  delle ore e un anello che si riempie fino alle ore di una giornata, 6 di default, impostabili in Impostazioni (l'arco
  si anima solo quando si cambia scheda).
- **Superfici a toni** con ombre tinte di indaco; barra in basso fluttuante con la scheda attiva piena.
- **Scala tipografica ridotta** (12, 14, 16, 20, 28, 36 px) su griglia da 4/8 px, tre pesi; cifre allineate.
- **Bersagli di tocco di almeno 48 px**; il grafico del mese è un unico cursore (tocco, scorrimento del dito,
  frecce da tastiera) perché 30 colonne sottili non sono bersagli accettabili.
- **Niente etichette in maiuscolo né stringhe unite da puntini**; stati vuoti che dicono cosa fare.
- **Contrasti**: `npm run contrast` (4,5:1 per il testo, 3:1 per elementi grafici, caso peggiore sui fondi sfumati)
  e axe-core nella prova nel browser. Le scale Radix sono "quasi" a norma: quattro colori sono stati scuriti.
- **WebView Android**: valori di riserva per `color-mix()` e `dvh`; niente `user-scalable=no`; colore della barra
  di stato per tema; tocco senza ritardo (indicazioni della skill `mobile-native`).
- **Avvio e icona**: avvio a tinta unita come lo sfondo dell'app (chiaro e scuro); icona con un orologio dentro un
  anello di avanzamento.

## 5. Versione web per iPhone

Un iPhone non installa gli APK e un'app iOS vera richiede l'iscrizione ad Apple Developer (99 €/anno, TestFlight):
per un uso personale si pubblica la stessa app come sito e la si aggiunge alla Home.

| Scelta | Motivo / limite |
|---|---|
| Sito statico su **GitHub Pages** (ramo `gh-pages`, costruito dal workflow `ore-lavoro-pages.yml`) | Gratuito, nessun server. Il link è pubblico ma contiene solo il codice dell'app, nessun dato. |
| Percorsi **relativi** (`base: './'`, `start_url: './'`) | L'app vive in una sottocartella (`…github.io/<repository>/`). |
| **Service worker** con elenco dei file e versione calcolata sul contenuto; `cache: 'reload'` quando si scaricano i file | Funziona senza rete. Senza `reload` si conserverebbe una copia vecchia di `index.html` dalla cache HTTP di GitHub Pages (10 minuti): lo verifica `tests/e2e/pwa.cjs`. |
| **Niente promemoria** | Sul web iPhone non esistono notifiche programmate sul telefono: solo notifiche inviate da un server. |
| **Backup con il pannello di condivisione** (`navigator.share` con file → File / iCloud Drive), ripiego sul testo da copiare | Safari non può scrivere file di nascosto: il salvataggio parte sempre da un tocco. |
| **Avviso dopo 7 giorni senza backup** («Più tardi» = 2 giorni) e proposta dopo ogni nuovo pagamento | I dati stanno nella memoria del browser e possono andare persi. Le date stanno in una chiave a parte (`ore-lavoro:backup`), non nel file di backup. |
| **Memoria persistente** (`navigator.storage.persist()`) | Safari la concede in base a criteri propri (ad esempio per le app sulla Home): non è garantita né verificabile da qui. |
| **Guida «Aggiungi alla Home»** in una scheda di Safari | Dati della scheda e dati dell'icona sono separati: chi inizia nel browser non li ritrova nell'app. |

Cosa non si può verificare senza un iPhone: comportamento reale di Safari (pannello di condivisione, memoria
persistente, barra di stato, tastiera). `tests/e2e/pwa.cjs` usa Chromium con lo schermo di un iPhone.

## 6. Fuori dal perimetro (per ora)

Sincronizzazione cloud, più datori di lavoro con tariffe diverse, esportazione PDF, app iOS nativa.
