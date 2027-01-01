# CourtSide Soundboard 2.3.0

## Novità 2.3.0

- Ingranditi in modo netto i nomi delle voci nel menu verticale: 19 px su tablet e 18 px su smartphone, icone e aree touch maggiorate. L'intervento usa selettori CSS ad alta priorità per prevalere sulle precedenti regole responsive.
- Aggiornata la versione applicativa e la cache offline a `courtside-soundboard-v15`.
- Nessuna modifica a `DB_NAME` o `DB_VERSION`: preset, playlist, associazioni e file audio locali rimangono nel database esistente.
- Il manifest continua a richiedere `display: fullscreen`; questa impostazione viene applicata quando Chrome installa una vera app web (WebAPK), non a una semplice scorciatoia del sito.

## Installazione Android: app vera o semplice collegamento

Per avere CourtSide nell'elenco **Impostazioni → App** e nel cassetto delle applicazioni, deve essere installata come app web tramite Chrome, non soltanto aggiunta come semplice scorciatoia.

1. Apri **Google Chrome** sul tablet e visita l'indirizzo HTTPS di CourtSide Pages.
2. Apri il menu ⋮ di Chrome e scegli **Installa app**. Se appare **Aggiungi a schermata Home**, aprilo e, nella finestra successiva, scegli **Installa** (non **Crea scorciatoia**).
3. Conferma **Installa** e attendi il completamento. Poi cerca “CourtSide” nell'elenco delle app Android o in **Impostazioni → App → Tutte le app**.
4. Apri la nuova app da quell'elenco o dal cassetto applicazioni. Il manifest richiede la modalità `fullscreen` per nascondere le barre di Chrome e di sistema, quando supportata dal browser/dispositivo.

Se in Chrome compare soltanto **Crea scorciatoia**, o se CourtSide compare solo come icona sulla schermata Home e non in Impostazioni → App, è stata creata una scorciatoia e non un WebAPK. In tal caso la modalità `fullscreen` del manifest non può rimuovere la barra di stato. Chrome può creare un WebAPK solo quando il dispositivo e i servizi Google supportano la procedura; il fallback può essere una scorciatoia. La pagina diagnostica `about://webapks` è facoltativa e mostra solo i WebAPK generati da Chrome: se CourtSide non è stata installata come WebAPK, è normale non trovarla lì.

Per dettagli sulla procedura di installazione, consulta la guida ufficiale [Google Chrome per Android – Usare le app web](https://support.google.com/chrome/answer/9658361?hl=it).

---

# CourtSide Soundboard 2.3.0

## Novità di questa versione

- I file audio singoli con durata **superiore a 30 minuti** vengono presentati come pad **LIST** e collocati in fondo alla soundboard insieme alle playlist. Restano file audio singoli: non vengono convertiti né duplicati.
- Rimossi il numero progressivo e il contatore di utilizzo dai pad, il totale dei pad nel menu, il riepilogo numerico degli audio attivi e il comando di azzeramento utilizzi dalla soundboard.
- Il pad in riproduzione è evidenziato da un bordo rosso spesso; quando la riproduzione termina, torna il bordo normale del gruppo BRANO o LIST.
- La logica di ordinamento e trascinamento tratta i file oltre 30 minuti come elementi del gruppo LIST.
- La versione mantiene lo stesso database locale e aggiorna la cache PWA. Non disinstallare l'app e non cancellare i dati del sito.

Prima dell'aggiornamento è comunque consigliato esportare un backup da **Backup / Ripristino**.
---

# CourtSide Soundboard v1.9.0

Soundboard sportiva installabile su smartphone e tablet Android. È una Progressive Web App (PWA), non un APK nativo. L'app funziona localmente nel browser e non invia la libreria audio a un server.

## Novità della versione 1.9.0

- Un file audio singolo con durata **superiore a 30 minuti** viene trattato visivamente e nell'ordinamento come un pad di tipo **LIST**: compare insieme alle playlist, in fondo alla soundboard. Il file resta una singola traccia audio e non viene trasformato in una playlist multi-traccia.
- Rimossi dalla soundboard il numero progressivo dei pad, il contatore degli utilizzi e il contatore del totale pad; rimossi anche il riepilogo degli audio attivi e il comando di azzeramento utilizzi dalla barra della soundboard.
- Durante la riproduzione, il pad attivo è evidenziato da un bordo rosso spesso.
- L'ordinamento mantiene prima i pad BRANO e poi i pad LIST, includendo automaticamente gli audio singoli oltre 30 minuti.
- Aggiornata la cache PWA per forzare il caricamento dei file della nuova versione.

## Funzioni incluse

- Il preset Principale conserva i pad standard e personalizzati importati da All-Sports; il preset Buon Compleanno e i nuovi preset partono vuoti. I pad si aggiungono soltanto su richiesta in modalità MODIFICA.
- Pad associabili a una traccia o a una playlist; nome e colore personalizzabili.
- Modalità presentazione e modifica; riordino drag-and-drop; pad larghi/grandi.
- Riproduzione di più pad contemporaneamente; tocco breve per avviare/arrestare; pressione prolungata e trascinamento per riordinare senza attivare MODIFICA.
- Fade manuale generale e fade-on-stop per pad.
- Volume master, mute interno all'app e guadagno individuale delle tracce.
- Taglio inizio/fine, fade-in/fade-out e ricerca per nome/tag.
- Playlist fino a 500 tracce, con shuffle e ripetizione/continuità.
- Coda di riproduzione; i contatori di utilizzo non sono mostrati nella soundboard.
- Preset multipli, clonazione, titolo/colore personalizzati e logo.
- Widget opzionali: mini web view, note e immagine personalizzata. L’interfaccia principale mantiene il controllo volume master.
- Indicatore rete/batteria quando supportato; non è presente il comando di blocco touch.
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

## Verifiche eseguite nella build v1.9.0

- Controllo sintattico JavaScript su `app.js` e `sw.js` (`node --check`).
- Test automatico della logica di riordino: spostamento all'interno del gruppo brani, all'interno del gruppo LIST e rilascio sul gruppo opposto con mantenimento dell'ordine brani-prima/playlist-in-fondo.
- Verifica dell'archivio ZIP e della presenza dei file necessari alla PWA.
- La gesture touch va verificata sul tablet reale dopo la pubblicazione: la simulazione browser di questo ambiente non ha consentito di aprire la pagina locale.

## Test rapido

- Sulla soundboard, tieni premuto un pad per circa 0,8 secondi finché viene evidenziato; senza sollevare il dito, trascinalo sopra un altro pad e rilascia. Non serve attivare MODIFICA.
- Un tocco breve continua ad avviare/arrestare il brano. Per configurare un tasto, attiva MODIFICA e toccalo.
- Importa una traccia MP3/WAV.
- Vai su Soundboard → MODIFICA → scegli un pad vuoto → seleziona la traccia → SALVA PAD.
- Esci da MODIFICA e prova avvio/stop, pressione prolungata con trascinamento, volume e FADE OUT.
- Crea una playlist, associa un altro pad e prova shuffle/ripetizione.
- Esporta un backup prima di cancellare i dati del browser o trasferire l'app.


## Interfaccia v1.8.0

La schermata soundboard è stata ridisegnata prendendo come riferimento l'organizzazione visiva di All-Sports Soundboard Pro: intestazione compatta, comandi principali, pulsanti colorati lucidi in griglia, e widget audio sotto la barra dei controlli. I colori sono assegnati automaticamente ai pulsanti che nell'XML usavano il colore predefinito; i colori personalizzati espliciti vengono mantenuti.


## Pulizia soundboard v1.8.0

- La soundboard mostra solo i pad con una traccia o una playlist valida; gli slot vuoti non occupano più spazio.
- I pad disattivati non compaiono in presentazione. Restano accessibili in modalità MODIFICA per poterli riattivare.
- La playlist Natale viene rimossa automaticamente dal database locale, se ancora presente, insieme al suo pulsante personalizzato.
- I file audio mancanti vengono richiesti solo quando sono necessari a un pad attivo o a una playlist ancora presente. Le tracce non utilizzate restano nella libreria e non vengono cancellate.
- La migrazione si applica al database locale esistente: non è necessario reimportare gli XML né cancellare i dati dell'app.


## Interfaccia 1.5.0

- Navigazione riunita in un menu laterale apribile dal pulsante in alto a sinistra.
- Nel menu sono presenti Soundboard, Libreria audio, Playlist, Preset, Coda, Plugin e widget, Note, Backup/Ripristino, Importa audio e Impostazioni.
- La rotella Impostazioni è stata spostata nel menu.
- La barra immediatamente sotto la testata contiene Preset, Modifica, Fade Out, Mute e Master Volume.
- Il pulsante Importa audio è stato rimosso dalla barra della soundboard e aggiunto al menu.
- Nessuna modifica al database locale: la build mantiene lo stesso DB_NAME e DB_VERSION, quindi non inizializza né cancella i preset e i file audio già presenti.


## Novità 1.6.0 — gestione pad e playlist

- La configurazione di un tasto consente di scegliere una traccia singola o una playlist, modificare colore, dimensione, nome, guadagno, stato attivo, tracking, ripetizione, shuffle, riproduzione continua e protezione dai tocchi doppi.
- Il comando **FADE OUT quando fermo questo tasto** è configurabile separatamente per ogni singolo tasto, con durata personalizzabile. Può essere attivato o disattivato indipendentemente dagli altri tasti.
- Da un tasto associato a un brano è disponibile **MODIFICA BRANO**: nome, tag, punto di inizio/fine, fade-in, fade-out di fine traccia e guadagno. Il file originale non viene modificato; i parametri vengono applicati in riproduzione.
- È possibile importare o sostituire un brano direttamente nella configurazione di un tasto.
- Qualsiasi tasto può essere eliminato, inclusi i tasti standard/predefiniti. L'eliminazione rimuove solo il tasto dal preset: il brano e le playlist rimangono nella libreria. I riferimenti nella coda vengono rimossi.
- È possibile duplicare un tasto e poi modificarne la copia.
- Nella modifica di una playlist è presente **AGGIUNGI FILE AUDIO**. I nuovi file vengono importati nella libreria locale e selezionati automaticamente nella playlist; si possono anche aggiungere/togliere brani già in libreria.
- I tasti sono ordinati automaticamente: brani singoli prima, playlist in fondo. Il marker **LIST** distingue i tasti playlist. I due gruppi hanno bordi di colore uniforme e diverso.
- Rimossa la legenda con i punti colorati “In riproduzione” e “Utilizzato”.
- L'aggiornamento mantiene lo stesso database IndexedDB e non richiede una nuova importazione della configurazione o dei file audio.

## Riferimento funzionale All-Sports

Le opzioni sono state allineate alla guida pubblica All-Sports: configurazione tasto con nome, scelta di file audio/playlist, abilitazione, tracking, fade-out su stop manuale, colore bordo e menu edit-mode; le funzioni documentate comprendono inoltre modifica, copia/spostamento ed eliminazione dei tasti. CourtSide mantiene un'implementazione originale e locale.


## Novità 1.8.0 — spostamento dei tasti con pressione prolungata

- In modalità presentazione, un tocco breve continua ad avviare/arrestare il tasto.
- Per spostare un tasto non è necessario attivare MODIFICA: tienilo premuto per circa 0,8 secondi finché compare il bordo di evidenziazione, poi trascinalo sopra il tasto di destinazione e rilascia.
- Le canzoni singole restano sempre nel gruppo superiore; i tasti playlist con etichetta **LIST** restano sempre nel gruppo inferiore.
- Se trascini una canzone su un tasto LIST, viene collocata alla fine del gruppo canzoni. Se trascini una playlist su una canzone, viene collocata all'inizio del gruppo LIST. Non è possibile invertire i due gruppi.
- Il riordino conserva nome, sorgente audio, fade-on-stop, guadagno, colore e altre impostazioni del tasto.
- In modalità MODIFICA resta disponibile il trascinamento desktop e il tocco apre il configuratore del tasto.
- Per non confondere lo spostamento con la riproduzione, l'app annulla il tocco breve generato alla fine di una pressione prolungata.

## Riferimento funzionale dell'app originale

La guida pubblica All-Sports descrive la configurazione dei tasti, la modifica del nome, l'associazione a tracce o playlist, la dissolvenza su stop, la selezione del colore del bordo e l'eliminazione. La guida descrive inoltre il trascinamento in modalità Edit per spostare/scambiare/eliminare, mentre in modalità Presentazione il tocco breve riproduce/arresta e la pressione prolungata mette in pausa/riprende. CourtSide mantiene la gestione dei comandi e delle impostazioni già descritta nelle versioni precedenti, ma per richiesta dell'utente assegna la pressione prolungata con trascinamento allo spostamento, senza richiedere prima MODIFICA.

Riferimenti pubblici:
- Google Play: https://play.google.com/store/apps/details?id=com.allsports.asplayer.playerpro
- Guida pulsanti (Edit Mode): https://allsportssoundboard.com/help_old/buttons/using-a-button-edit-mode/
- Configurazione tasto: https://allsportssoundboard.com/help_old/buttons/setting-up-a-button/
- Elenco funzioni: https://allsportssoundboard.com/features/


## Aggiornamento 1.8.0
- Rimossa la funzione e il pulsante di cambio vista/numero pad: vengono mostrati tutti i pulsanti configurati.
- Spostata l'intera barra operativa (Preset, Modifica, Fade Out, Mute e Master Volume) nell'intestazione superiore.
- Menu laterale confermato come elenco verticale a una voce per riga.
- Soundboard con griglia a sei colonne su tablet e pad leggermente più alti; layout compatto dedicato agli smartphone.
- Aggiornata la cache offline per forzare l'installazione della nuova interfaccia.

### Test rapido v1.9.0

- Associa a un pad un file audio di 31 minuti: deve apparire con etichetta LIST ed essere ordinato dopo i pad BRANO e insieme alle playlist.
- Associa un file audio di 30 minuti esatti: resta un pad BRANO.
- Avvia un pad: il suo bordo diventa rosso e più spesso; fermalo e verifica che il bordo ritorni al colore normale.
- Verifica che la numerazione dei pad e i contatori/indicatori di utilizzo non siano più visualizzati.


## Novità della versione 2.0.0

- Le finestre di creazione e modifica dei tasti si aprono a schermo intero, con barra dei comandi sempre accessibile e contenuto scorrevole.
- La soundboard è suddivisa in due riquadri distinti: **BRANI** per le tracce singole fino a 30 minuti e **PLAYLIST / LIST** per le playlist e i file audio singoli superiori a 30 minuti.
- In modalità MODIFICA è possibile aggiungere direttamente un nuovo pad BRANO o un nuovo tasto LIST dal riquadro corrispondente; dopo il salvataggio, i tasti vengono ordinati nel gruppo corretto.
- La griglia torna a **7 colonne** su tablet e schermi più ampi; sugli smartphone resta a 3 colonne.
- Rimosse le istruzioni in piccolo nella parte inferiore della soundboard.
- Ridotto lo spazio tra l'intestazione e l'inizio dei riquadri dei pad.
- Il database locale e i collegamenti audio non vengono azzerati dall'aggiornamento.

## Verifiche previste dopo la pubblicazione

- Aprire un pad esistente e verificare che l'editor occupi tutto lo schermo.
- Attivare MODIFICA e provare sia **NUOVO PAD** sia **NUOVO TASTO LIST**.
- Verificare che un brano singolo resti nel riquadro BRANI, una playlist nel riquadro PLAYLIST / LIST e un audio oltre 30 minuti nel riquadro PLAYLIST / LIST.
- Provare il trascinamento tra pad all'interno dello stesso gruppo: il riordino conserva la separazione BRANI prima e LIST in fondo.


## Novità della versione 2.1.0

- La PWA installata richiede la modalità `fullscreen` tramite il manifest, per nascondere la barra di stato Android con orario, data, batteria e indicatori di sistema. Il browser può applicare la modifica dopo aver aggiornato il manifest dell'app installata e riavviato CourtSide.
- Rimossi i titoli visibili dei gruppi BRANI e PLAYLIST/LIST. Restano le due sezioni distinte, con un bordo esterno marcato da 3 px: oro per i brani e azzurro per le playlist/audio lunghi.
- Nessuna modifica al database locale, ai preset, alle playlist o ai file audio.

### Nota sulla modalità fullscreen Android

La proprietà `display` del manifest è impostata su `fullscreen`, con `display_override` che preferisce `fullscreen` e ricade su `standalone` solo quando non supportato. La barra di sistema può essere nuovamente mostrata temporaneamente con un gesto dal bordo superiore, secondo il comportamento del dispositivo Android. Se l'icona installata non recepisce immediatamente il nuovo display mode, chiudi completamente l'app, aprila quando il browser ha aggiornato il manifest e riprova. Non cancellare i dati del sito.


## Novità della versione 2.2.0

- Ingranditi i testi delle voci del menu verticale (13 px) e le relative aree touch (46–47 px).
- Allargato leggermente il menu per rendere leggibili le voci più lunghe.
- Aggiornata la cache del service worker a `courtside-soundboard-v14`.
- Aggiornata la versione applicativa a 2.2.0 senza cambiare `DB_NAME` o `DB_VERSION`: preset, playlist e file audio locali non vengono azzerati.
- Il manifest continua a richiedere `display: fullscreen` su Android. Questo parametro era già presente nella 2.1.0: se la barra di stato resta visibile, normalmente il WebAPK installato non ha ancora recepito l'aggiornamento del manifest.

### Forzare l'aggiornamento della modalità fullscreen su Chrome Android

1. Collega il tablet al Wi-Fi e, preferibilmente, all'alimentazione.
2. Chiudi CourtSide dalla schermata delle app recenti.
3. In Android apri Impostazioni → App → CourtSide → **Arresto forzato**.
4. Apri Chrome e digita `about://webapks` nella barra degli indirizzi.
5. Trova CourtSide e premi **Update/Aggiorna**.
6. Avvia CourtSide, poi chiudila nuovamente e forza l'arresto come al punto 3.
7. Riaprila dalla sua icona. In modalità `fullscreen` Android nasconde la barra di stato e quella di navigazione; un gesto dal bordo può mostrarle temporaneamente.

Non disinstallare l'app e non cancellare i dati del sito: la modalità di visualizzazione è gestita dal WebAPK, mentre i dati applicativi restano nello stesso database locale.


## Novità della versione 2.3.0

- Il menu verticale ora usa testi grandi: 19 px su tablet, 18 px su smartphone; pulsanti alti 64 px (60 px su smartphone), icone 27 px/25 px e larghezza massima 390 px.
- I testi dei comandi e delle etichette del menu sono stati aumentati, così da renderli leggibili anche a distanza sul tablet.
- Aggiornata la cache del service worker a `courtside-soundboard-v15`.
- Nessuna migrazione distruttiva: stesso archivio IndexedDB (`courtside-soundboard-db`, versione 1).
