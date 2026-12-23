# Ore Lavoro

App per conteggiare le ore lavorative a paga oraria: inserimento dei turni, calendario,
guadagni a tariffa oraria, saldo ore e saldo paga, promemoria, backup. È un'app Android (APK) e,
per chi ha un iPhone, una versione web da aggiungere alla schermata Home.

I dati restano solo sul telefono. Il piano di progetto e le regole di calcolo sono in
[PROGETTO.md](PROGETTO.md).

## Installare l'app

1. Su GitHub: **Actions → Ore Lavoro - APK Android →** ultima esecuzione riuscita → scarica
   `ore-lavoro-apk` e apri lo zip.
2. Copia `app-release.apk` sul telefono e aprilo. Android chiede di consentire l'installazione
   da origini sconosciute: accetta.

Gli APK hanno tutti la stessa firma: una versione nuova si installa sopra la vecchia e i dati
restano. Prima di disinstallare l'app, esporta un backup da Impostazioni.

## Versione per iPhone (web)

Un iPhone non installa gli APK. La stessa app si pubblica come sito su GitHub Pages
(ramo `gh-pages`, aggiornato dal workflow **Ore Lavoro - Versione web**) e si aggiunge alla Home:

1. Da **Safari** apri il link del sito (`https://<utente>.github.io/<repository>/`).
2. Tocca **Condividi → Aggiungi alla schermata Home** e apri l'app dall'icona.

I dati dell'icona sulla Home e quelli della scheda di Safari sono separati: si inizia dall'icona.
L'app propone una guida finché è aperta in una scheda di Safari.

Differenze rispetto all'app Android:

- **Niente promemoria**: sul web iPhone non esistono notifiche programmate sul telefono (solo notifiche
  inviate da un server). La scheda Promemoria non compare.
- **Backup**: «Salva backup» apre il pannello di condivisione (File, iCloud Drive…). L'app avvisa dopo 7 giorni
  senza backup e lo propone dopo ogni pagamento registrato. I dati stanno nella memoria del browser: se si
  cancella l'app o Safari elimina i dati del sito, senza backup si perdono.
- **Senza rete**: i file dell'app si salvano sul telefono (service worker); una versione nuova si vede alla
  riapertura successiva.

Il codice è lo stesso dell'APK: le parti della versione web sono attive solo fuori da Android
(`src/platform/env.js`) e il pacchetto installabile si costruisce a parte (`npm run pages`), quindi l'APK non cambia.

## Sviluppo

```
npm install
npm test          # test della logica di calcolo
npm run contrast  # contrasti dei colori (testo 4,5:1, elementi grafici 3:1)
npm run e2e       # prova nel browser con schermo da telefono + accessibilità (axe-core) + versione per iPhone (senza rete, aggiornamenti); richiede Chromium di Playwright
npm run dev       # app nel browser
npm run web       # pagina unica per provare l'app (dist/prova.html)
npm run pages     # versione web installabile (dist-pages/): manifest, icone, service worker
npm run pwa-icons # rigenera pwa/icons/*.png da pwa/icon.svg
npm run tokens    # rigenera src/tokens.css dalle palette Radix Colors
npm run icons     # rigenera src/ui/icons.js dalle icone Lucide
npm run android   # build web + copia nel progetto Android
cd android && ./gradlew assembleRelease   # richiede JDK 21 e Android SDK
```

La chiave di firma (`android/app/ore-lavoro.keystore`) è nel repository di proposito, per avere
una firma stabile senza configurare segreti. Va bene per un'app personale installata a mano;
per pubblicare sul Play Store va sostituita con una chiave privata.
