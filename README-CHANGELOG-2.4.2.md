# CourtSide Soundboard 2.4.2

## Posizionamento fisso dei tasti

- Ogni tasto memorizza una posizione di griglia indipendente (`gridPosition`) nel proprio riquadro.
- Il trascinamento su una cella vuota sposta esclusivamente il tasto trascinato: gli altri non vengono compattati né rinumerati.
- Il rilascio sopra un tasto occupato scambia soltanto le posizioni dei due tasti.
- Le posizioni vengono salvate in IndexedDB e conservate nei backup ZIP.
- La stessa gesture è attiva sia in MODIFICA sia nella schermata normale: pressione prolungata, poi trascinamento.
- Le celle libere vengono evidenziate durante il trascinamento; viene resa disponibile anche una riga di destinazioni oltre l'ultima riga occupata.
- Il trascinamento tra i gruppi BRANI e LIST è impedito, così i due riquadri restano separati.

## Compatibilità

- I dati esistenti senza `gridPosition` vengono migrati al primo rendering mantenendo l'ordine visualizzato precedente.
- I pulsanti nascosti/disattivati conservano la propria posizione.
- Non vengono modificati i file audio, le playlist, i preset o i relativi parametri.
- Il backup ZIP e i vecchi backup JSON restano supportati.
