# CourtSide Android APK — progetto 1.0.5

Questo progetto compila una vera app Android WebView immersiva per CourtSide. Il contenuto web incluso nell'APK è la versione 2.4.2.

## Build GitHub Actions

1. Caricare il contenuto della cartella del progetto nella root del repository `courtside-soundboard`, includendo anche `.github` e `native-android`.
2. Aprire Actions e avviare `Build CourtSide Android APK` (oppure attendere il push automatico).
3. Scaricare l'artifact `CourtSide-Soundboard-Android-APK`; contiene `app-debug.apk` e il relativo SHA-256.

## Installazione e migrazione dati

Installare l'APK senza rimuovere la vecchia PWA. Aprire la nuova app, quindi usare Backup / Ripristino per importare il backup ZIP esportato dalla versione web. Conservare il backup originale fino alla verifica di tutti i preset e i brani.

## Posizionamento tasti 2.4.2

I tasti memorizzano una posizione fissa per cella. Trascinando su una cella libera si sposta soltanto il tasto trascinato; trascinando su un altro tasto si scambiano solo le due posizioni. Le celle aggiuntive di destinazione vengono mostrate durante la pressione prolungata.
