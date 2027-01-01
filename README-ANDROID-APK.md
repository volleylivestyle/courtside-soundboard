# CourtSide Soundboard — passaggio alla vera app Android

Questa aggiunta crea un APK Android autonomo. La pagina GitHub Pages attuale resta disponibile, ma non sarà più necessaria per usare l'APK dopo l'installazione.

## Prima di aggiornare GitHub: salva la configurazione sul tablet

1. Apri CourtSide nella vecchia versione dal Chrome del tablet.
2. Dal menu apri **Backup / Ripristino**.
3. Premi **Esporta backup** (la versione aggiornata genera un archivio ZIP).
4. Verifica che il file ZIP sia stato scaricato nella cartella Download.

Il backup ZIP include preset, pulsanti, playlist, impostazioni e file audio in formato binario, senza conversione base64. Il vecchio backup JSON resta importabile. Non cancellare né disinstallare la vecchia PWA.

## Caricare il progetto nel repository esistente

1. Estrai questo ZIP sul PC.
2. Nel repository GitHub `courtside-soundboard`, usa **Add file → Upload files**.
3. Carica anche la cartella `native-android` e la cartella nascosta `.github` (in Esplora file Windows abilita **Visualizza → Mostra → Elementi nascosti** per vedere `.github`).
4. Puoi lasciare i file PWA nella root: GitHub Pages continua a funzionare.
5. Come messaggio commit usa `Aggiunge progetto APK Android CourtSide` e premi **Commit changes**.

## Scaricare l'APK compilato

1. Nel repository GitHub apri la scheda **Actions**.
2. Seleziona **Build CourtSide Android APK**.
3. Apri l'esecuzione più recente e attendi il completamento verde.
4. In fondo alla pagina, nella sezione **Artifacts**, scarica `CourtSide-Soundboard-Android-APK`.
5. Estrai l'archivio: contiene `app-debug.apk` e il relativo checksum.

La compilazione avviene sui runner GitHub perché in questo ambiente di preparazione non sono installati Android SDK e Gradle. Il progetto e il workflow sono già predisposti per generare l'APK.

## Installare e trasferire i dati sul Galaxy Tab S7 SM-T875

1. Copia `app-debug.apk` sul tablet (USB, Drive, email o download).
2. Apri il file con **Archivio / I miei file**.
3. Se Android lo chiede, autorizza temporaneamente l'installazione da quella sorgente.
4. Premi **Installa** e poi **Apri**.
5. Nell'app nativa apri **Menu → Backup / Ripristino → Scegli backup**.
6. Seleziona il backup ZIP esportato dalla vecchia CourtSide. I vecchi backup JSON sono ancora supportati.
7. Attendi il messaggio di ripristino completato e verifica i brani.

L'APK contiene già tutta l'interfaccia e il motore audio: dopo l'installazione e il ripristino non serve Internet per la soundboard. Internet serve soltanto per contenuti web facoltativi o per scaricare futuri aggiornamenti APK.

## Note importanti

- Non disinstallare la PWA e non cancellarne i dati finché non hai verificato il nuovo APK.
- La prima installazione è un APK di sviluppo/debug per uso personale e sideload, non un pacchetto da pubblicare sul Play Store.
- La chiave debug rimane fissa nel progetto affinché le versioni APK successive possano aggiornare questa installazione senza cambiare firma; non è una chiave di produzione.
- La modalità immersiva nasconde le barre di sistema; con un gesto dal bordo Android può mostrarle temporaneamente.
- È stato aggiunto un servizio foreground per sostenere l'audio quando l'app passa in background; la prova effettiva di continuità va fatta sul Tab S7.
