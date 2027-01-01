# CourtSide Soundboard — Android APK

Questo progetto compila una vera applicazione Android installabile (APK) per Android 10 o successivo, incluso Samsung Galaxy Tab S7 SM-T875.

## Architettura

- La schermata CourtSide e il motore audio esistente sono incorporati nell'APK, sotto `app/src/main/assets/www`.
- L'interfaccia viene caricata da un'origine HTTPS locale (`appassets.androidplatform.net`), quindi IndexedDB funziona senza collegarsi a GitHub o a Internet.
- L'Activity Android usa la modalità immersiva: nasconde barra di stato e barra di navigazione durante l'uso; un gesto dal bordo può mostrarle temporaneamente secondo le regole Android.
- Il display resta acceso mentre l'app è in primo piano.
- I file audio vengono scelti attraverso il selettore documenti Android e copiati nel database locale IndexedDB.
- Durante la riproduzione viene avviato un servizio foreground di tipo mediaPlayback con notifica e wakelock, per mantenere vivo il processo quando l'app passa in background. La continuità audio va verificata sul dispositivo reale.
- I backup esportati dall'APK vengono salvati in `Download/CourtSide`.

## Migrazione dalla versione PWA

La memoria del Chrome/PWA è separata dalla memoria WebView dell'APK. Prima di installare l'APK:

1. Aprire la vecchia CourtSide dal Chrome e collegarsi mentre è ancora funzionante.
2. Aprire **Menu → Backup / Ripristino → Esporta backup ZIP**.
3. Attendere il download del file `courtside-backup-AAAA-MM-GG.zip` e verificare che sia presente in Download.
4. Installare l'APK senza rimuovere la vecchia icona PWA.
5. Avviare CourtSide Android, aprire **Menu → Backup / Ripristino → Scegli backup** e selezionare il file ZIP appena esportato.
6. Attendere il messaggio di ripristino completato, quindi provare alcuni pad e playlist.
7. Solo dopo aver verificato la riproduzione, decidere se mantenere o rimuovere la vecchia PWA.

Il backup ZIP contiene `manifest.json` con la configurazione e gli audio come file binari separati. La nuova esportazione evita la conversione Base64 che provocava picchi di memoria; i vecchi backup JSON restano importabili. Assicurarsi che sul tablet ci sia spazio libero sufficiente. Non cancellare i dati della vecchia PWA prima di aver verificato il nuovo APK.

## Compilazione automatica con GitHub Actions

Il repository include `.github/workflows/build-courtside-apk.yml`. Dopo aver caricato questa cartella `native-android` e il workflow nel repository GitHub (ramo `main`), il push avvia la compilazione. È possibile avviarla anche manualmente da **Actions → Build CourtSide Android APK → Run workflow**.

A compilazione terminata, aprire la run completata e scaricare l'artifact **CourtSide-Soundboard-Android-APK**. All'interno si trova `app-debug.apk`, installabile sul tablet.

## Toolchain

- Android Gradle Plugin 8.13.2
- Gradle 8.13
- JDK 17
- Android SDK platform 35 / build-tools 35.0.0
- AndroidX WebKit 1.17.1

Il progetto usa una chiave di sviluppo/debug fissa inclusa nel progetto per consentire aggiornamenti sideload firmati con la stessa firma. È una chiave di test, non va usata per pubblicare su Google Play o per un'app di produzione distribuita a terzi.


## Aggiornamento 1.0.2

Questa build include la palette dei colori dei pad: mostra tutti i colori effettivamente utilizzati dai tasti configurati in tutti i preset e mantiene la scelta di un colore personalizzato.
