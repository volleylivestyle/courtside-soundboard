# CourtSide Soundboard v1.2.0

Soundboard sportiva installabile su smartphone e tablet Android. È una Progressive Web App (PWA), non un APK nativo. L'app funziona localmente nel browser e non invia la libreria audio a un server.

## Funzioni incluse

- 40 pad standard per preset, più pad personalizzati; sui telefoni vengono mostrati inizialmente 21 pad per ridurre lo scorrimento, con comando per visualizzarne 40.
- Pad associabili a una traccia o a una playlist; nome e colore personalizzabili.
- Modalità presentazione e modifica; riordino drag-and-drop; pad larghi/grandi.
- Riproduzione di più pad contemporaneamente, stop, pausa/ripresa con pressione prolungata.
- Fade manuale generale e fade-on-stop per pad.
- Volume master, mute interno all'app e guadagno individuale delle tracce.
- Taglio inizio/fine, fade-in/fade-out e ricerca per nome/tag.
- Playlist fino a 500 tracce, con shuffle e ripetizione/continuità.
- Coda di riproduzione, monitoraggio dei pad utilizzati e reset statistiche.
- Preset multipli, clonazione, titolo/colore personalizzati e logo.
- Widget: misuratore audio, mini web view, note, immagine personalizzata e controllo gain.
- Blocco touch dell'interfaccia, indicatore rete/batteria quando supportato.
- Backup completo JSON con preset, playlist, impostazioni e file audio incorporati.
- Importazione di una configurazione convertita da All-Sports Soundboard Pro XML, con collegamento automatico ai file originali selezionando cartelle o file multipli.
- Guadagno individuale del pad, applicato in combinazione con il guadagno della traccia.
- Archivio IndexedDB locale e shell PWA disponibile offline dopo il primo caricamento.

## Installazione su Android

1. Pubblica il contenuto di questa cartella su un indirizzo HTTPS (per esempio GitHub Pages).
2. Apri l'indirizzo con Chrome su Android e attendi il primo caricamento completo.
3. Dal menu di Chrome scegli **Installa app** oppure **Aggiungi a schermata Home**. Su alcuni dispositivi compare anche il pulsante INSTALLA APP nella barra superiore.
4. Apri CourtSide dalla nuova icona. Dopo il primo caricamento, l'interfaccia può essere aperta anche senza connessione.
5. Importa i tuoi file audio dalla scheda Libreria audio. I file vengono salvati nell'archivio locale del browser su quel dispositivo.

Per pubblicarla con GitHub Pages: crea un repository, carica **il contenuto** di questa cartella nella directory pubblicata (root o `/docs`, secondo le impostazioni del repository), poi abilita GitHub Pages nelle impostazioni del repository. Il sito deve essere raggiungibile in HTTPS affinché installazione e service worker funzionino.

## Backup e trasferimento tra dispositivi

Usa **Backup / Ripristino → Esporta backup** per generare un JSON contenente anche i file audio. Copia il backup sul secondo dispositivo, apri CourtSide e seleziona **Ripristina da backup**. Un backup con molti file audio può essere voluminoso: conserva una copia esterna.

## Limiti tecnici della versione PWA

Questa consegna non è un APK nativo. La PWA non può silenziare la suoneria o i suoni di sistema, modificare il volume fisico Android, controllare altre app, né garantire che Android mantenga la riproduzione se il sistema sospende Chrome in background. Per eventi è consigliabile tenere CourtSide aperta in primo piano e disattivare temporaneamente l'ottimizzazione batteria per Chrome, secondo le opzioni del dispositivo.

La decodifica dei formati audio dipende dal browser/dispositivo: MP3 e WAV sono generalmente i formati più interoperabili; M4A/AAC/MP4 possono variare. I file protetti da DRM non sono utilizzabili. Nessun file audio è fornito con l'app.

## Migrazione da All-Sports Soundboard Pro

1. Apri **Backup / Ripristino** e scegli **Importa configurazione All-Sports**.
2. Seleziona il file JSON di conversione generato per il tuo archivio XML.
3. Nella finestra successiva seleziona la cartella `Music` del tablet, poi ripeti scegliendo `Download`. È possibile aggiungere anche file audio singoli.
4. L’app confronta i percorsi relativi e i nomi dei file; quelli non riconosciuti restano elencati come mancanti nella Libreria audio.
5. Dopo il collegamento, esporta un backup CourtSide per conservare configurazione e media insieme.

I dati audio non vengono caricati su GitHub: sono copiati nell’archivio IndexedDB locale del dispositivo. Per i nomi duplicati è necessario selezionare la cartella che conserva i percorsi interni, non i singoli file.

## Verifiche eseguite nella build v1.2.0

- Apertura dell’interfaccia e rendering di 40 pad su viewport tablet/desktop.
- Rendering predefinito di 21 pad su viewport smartphone e passaggio a 40.
- Import di un WAV, associazione del file a un pad, avvio audio e dissolvenza.
- Apertura degli editor per pad e playlist; assenza di errori JavaScript nei flussi testati.
- Aggiunta del parser del pacchetto JSON migrato e della funzione di associazione audio tramite percorsi relativi / nomi file.

## Test rapido

- Importa una traccia MP3/WAV.
- Vai su Soundboard → MODIFICA → scegli un pad vuoto → seleziona la traccia → SALVA PAD.
- Esci da MODIFICA e prova avvio/stop, pressione prolungata, volume e FADE OUT.
- Crea una playlist, associa un altro pad e prova shuffle/ripetizione.
- Esporta un backup prima di cancellare i dati del browser o trasferire l'app.


## Interfaccia v1.2.0

La schermata soundboard è stata ridisegnata prendendo come riferimento l'organizzazione visiva di All-Sports Soundboard Pro: intestazione compatta, comandi principali, pulsanti colorati lucidi in griglia, e widget audio sotto la barra dei controlli. I colori sono assegnati automaticamente ai pulsanti che nell'XML usavano il colore predefinito; i colori personalizzati espliciti vengono mantenuti.
