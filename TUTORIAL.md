# 📖 Tutorial Completo di KidCut Studio

Benvenuti nel tutorial passo-passo di **KidCut Studio**!  
Qui trovi la spiegazione semplice di **tutte le funzioni** dell'app, divisa in tre parti:
1. [Area Genitore (`admin.php`)](#1-area-genitore-adminphp)
2. [Caricare Video e Foto dal Cellulare (`upload.php`)](#2-caricare-video-e-foto-dal-cellulare-uploadphp)
3. [Montare Insieme nell'Editor (`index.php`)](#3-montare-insieme-nelleditor-indexphp)
4. [Scorciatoie da Tastiera e Domande Frequenti (FAQ)](#4-scorciatoie-da-tastiera-e-faq)

---

## 1. Area Genitore (`admin.php`)

Questa sezione è riservata al genitore: le bambine non possono entrarci e non vedono mai le chiavi Firebase.

### 🔐 Primo accesso e Password Amministratore
1. Apri `https://tuosito.it/kidcut/admin.php`.
2. La prima volta scegli una **Password Amministratore** (almeno 6 caratteri) e confermala.
3. Puoi cliccare sull'icona **👁️** per controllare cosa stai scrivendo.
4. La password viene salvata cifrata (`bcrypt`) in `config/settings.json` (protetto da `.htaccess`).

### ☁️ Sezione 1 — Credenziali Cloud (Firebase e Archiviazione Media)
- **Nome del Progetto Video:** il titolo mostrato in alto nell'editor (es. *"Le Nostre Vacanze 2027"*).
- **Dove salvare Video e Foto:**
  - **Firebase Storage (Cloud — Consigliato):** salva i file direttamente su Google Cloud, ideale per video più lunghi e senza limiti del server PHP.
  - **Server PHP Locale (`uploads/`):** salva i file direttamente sul tuo hosting PHP. Funziona subito gratis senza configurare Firebase Storage.
- **⚡ Incolla veloce da Firebase Console:** incolla l'intero blocco `const firebaseConfig = { ... };` copiato da Firebase Console e clicca **✨ Compila automaticamente i campi sotto** per riempire tutti i campi in un clic.
- Clicca **💾 Salva Credenziali Cloud**. In cima alla pagina vedrai i due badge di stato diventare verdi (**✅ Sync Real-Time attivo**).

### 👧👧 Sezione 2 — Profili delle 2 Bambine
Per ciascuna delle due bambine puoi impostare:
- **Nome:** appare nel login, nella barra di presenza e sulle clip che sta modificando.
- **Avatar Emoji:** clicca su una delle emoji rapide (🦄, 🦋, 🐼, 🦊, 🐱, 🐰, 🌟, 🎨, 🎬, 🌈, 🍓, 🚀) oppure scrivi qualsiasi emoji.
- **Colore distintivo:** il colore con cui l'altra bambina vedrà evidenziate le sue clip sulla timeline.
- **PIN segreto (4–6 cifre):** lascia il campo vuoto se vuoi mantenere il PIN attuale. I PIN predefiniti iniziali sono `1234` (profilo 1) e `5678` (profilo 2).
- Clicca **💾 Salva Profili Bambine**.

### 📱 Sezione 3 — QR Code per Upload da Cellulare
- Il QR Code punta automaticamente alla pagina `upload.php` del tuo sito.
- Puoi farlo inquadrare dallo smartphone oppure cliccare **📋 Copia** per inviare il link su WhatsApp/Messaggi.

### 🛡️ Sezione 4 — Cambia Password Amministratore
- Inserisci la password attuale e quella nuova per aggiornarla in qualsiasi momento.

---

## 2. Caricare Video e Foto dal Cellulare (`upload.php`)

Una pagina super semplice pensata per lo schermo dello smartphone.

### Come si usa
1. **Inquadra il QR Code** (dal pannello Admin oppure cliccando **📱 Carica da Cellulare** dentro l'Editor).
2. **Scegli il tuo profilo** toccando il tuo avatar e inserisci il tuo **PIN**.
3. Scegli una delle due grandi tessere colorate:
   - **🖼️ Scegli dalla Galleria:** permette di selezionare **uno o più file** insieme (Video MP4/MOV/WebM, Foto JPG/PNG/WebP/GIF, Audio MP3/WAV/M4A).
   - **📸 Scatta o Registra:** apre direttamente la fotocamera del telefono per scattare una foto o girare un video sul momento.
4. **Controlla l'avanzamento:** per ogni file vedrai una piccola anteprima (thumbnail) e una **barra di progresso** (`0% → 100%`).
5. Appena compare **✅ Caricato! Pronto nell'Editor**, il file è già apparso automaticamente nella libreria su Mac e Windows!
6. In basso, nella sezione **☁️ File già nella Libreria**, puoi vedere subito gli ultimi file condivisi.

---

## 3. Montare Insieme nell'Editor (`index.php`)

L'editor è diviso in **4 zone**: Libreria Media (sinistra), Anteprima/Player (centro), Proprietà/Titoli (destra) e Timeline Multi-Traccia (in basso).

### 👋 Accesso
1. Apri `index.php` sul Mac o sul PC Windows.
2. Clicca sul tuo profilo, inserisci il tuo **PIN** e premi **🚀 Apri l'Editor!**.

---

### 📁 Libreria Media (Pannello Sinistro)
Qui trovi tutti i video, le foto e gli audio caricati dal cellulare o dal computer:
- **⬆️ Carica Video / Foto dal PC:** clicca il pulsante per scegliere i file dal computer **oppure trascinali direttamente** dal Finder (Mac) / Esplora Risorse (Windows) dentro il riquadro tratteggiato.
- **Filtri rapidi:** usa i pulsanti **Tutti**, **🎬 Video**, **🖼️ Foto**, **🎵 Audio** per trovare subito quello che cerchi.
- **Riconoscere chi ha caricato un file:** il pallino colorato su ogni scheda indica quale bambina l'ha caricato.
- **Aggiungere alla Timeline (2 modi):**
  1. Clicca il pulsante **+ Timeline** sulla scheda: il file viene accodato automaticamente alla fine della traccia giusta.
  2. **Trascina la scheda** direttamente sulla timeline nel punto esatto in cui vuoi posizionarla!
- **Foto sulla Timeline:** quando aggiungi una foto, dura **4 secondi** di default (ma puoi allungarla o accorciarla quanto vuoi).

---

### 🎞️ Player Unificato — Anteprima (Centro)
Lo schermo nero in centro mostra in tempo reale il vostro film esattamente dove si trova la **testina rossa** sulla timeline:
- Passa fluidamente da un **video** a una **foto** e mostra i **titoli in sovraimpressione** (oppure su sfondo colorato/nero se sotto non c'è nulla).
- **Controlli sotto il video:**
  - `⏮️` Torna all'inizio (`00:00.0`).
  - `⏪` Indietro di 1 secondo.
  - `▶️ / ⏸️` Riproduci o metti in pausa (puoi usare anche la **Barra Spaziatrice**!).
  - `⏩` Avanti di 1 secondo.
- A destra trovi il **Timecode** (`tempo corrente / durata totale`).

---

### ✨ Creare e Personalizzare i Titoli (Pannello Destro)
1. Clicca **✨ Aggiungi Titolo** (in alto nella Libreria oppure nella barra della Timeline).
2. Viene creata una clip viola/rosa di **3 secondi** sulla traccia **T1 — Titoli** esattamente dove si trova la testina rossa.
3. Nel pannello **🎨 Proprietà** a destra puoi personalizzare tutto **in diretta** (l'altra bambina vede cambiare il titolo mentre scrivi!):
   - **✏️ Testo del Titolo:** scrivi il testo (anche su più righe).
   - **🎨 Colore del Testo:** scegli uno degli 8 colori pronti oppure clicca il selettore colore per qualsiasi sfumatura.
   - **🔤 Stile Carattere (Font):** scegli tra 5 font leggibili e divertenti (*Fredoka*, *Baloo*, *Comic*, *Nunito*, *Macchina da scrivere*).
   - **📏 Dimensione:** *Piccolo*, *Medio*, *Grande*, *Gigante*.
   - **📍 Posizione sullo schermo:** *⬆️ Alto*, *⏺️ Centro*, *⬇️ Basso*.
   - **🖼️ Sfondo Titolo:**
     - *Nessuno:* solo testo con ombra leggibile sopra video/foto.
     - *Fumetto:* testo dentro una targhetta scura arrotondata.
     - *Schermo:* riempie tutto lo schermo con uno sfondo sfumato (perfetto per titoli di apertura o di chiusura!).

---

### 🎬 Timeline Multi-Traccia (In Basso)

La timeline ha **4 tracce sovrapposte**:
- **T1 — ✨ Titoli (Viola/Rosa):** testi in sovraimpressione sopra tutto.
- **V1 — 🎬 Video & Foto (Blu per i video, Arancione per le foto):** la traccia visiva principale.
- **A1 — 🔊 Audio Video (Verde):** quando aggiungi un video alla timeline, il suo audio viene **separato automaticamente su A1** (così puoi spostarlo, tagliarlo o eliminarlo indipendentemente dal video!). Per video aggiunti prima di questo aggiornamento, seleziona la clip e clicca **🔊 Estrai Audio su Traccia A1** nel pannello a destra.
- **A2 — 🎙️ Voce / Musica (Corallo/Rosa):** ospita le registrazioni vocali dal microfono e i file musicali, e suona **insieme** ad A1!

### 🎙️ Doppiaggio dal Vivo (Registra Audio mentre gira il Video!)
1. Sposta la **testina rossa** nel punto della timeline da cui vuoi iniziare a doppiare.
2. Clicca **🎙️ Doppiaggio (REC)** nella barra della timeline.
3. Il video parte **subito in riproduzione** mentre il microfono registra la tua voce! Sulla traccia **A2** vedrai allungarsi in diretta la clip rossa di registrazione e in alto la barra con il timer e il livello della voce.
   - *(Consiglio: lascia attiva la spunta **🔇 Silenzia audio sotto** se non usi le cuffie, così il microfono non registra l'eco delle casse!)*
4. Quando hai finito, clicca **⏹️ Ferma & Salva** (oppure premi la **Barra Spaziatrice**): la voce viene salvata nella libreria e posizionata esattamente nel punto in cui hai iniziato a parlare!

### 🎬 Esportare la Timeline come Video Completo
1. Quando il montaggio è finito, clicca **🎬 Esporta Video** in alto a destra.
2. Scegli il **nome del file** e la **qualità** (*HD 720p* consigliata o *Full HD 1080p*).
3. Clicca **🚀 Avvia Esportazione**: l'app unisce automaticamente tutti i video, le foto, i titoli in sovraimpressione e le due tracce audio (**A1 + A2**) in un unico file video (`.mp4` o `.webm`) pronto da scaricare e condividere!

#### Tutte le operazioni sulle clip:
1. **Spostare la Testina Rossa (Playhead):** clicca o trascina in qualsiasi punto del **righello dei secondi** (`0s, 2s, 4s...`) oppure trascina la punta rossa della testina.
2. **Spostare una clip (anche tra una traccia e l'altra!):** afferra il centro di una clip e trascinala a destra/sinistra oppure **su/giù** su un'altra traccia dello stesso tipo (es. da `V1` a `V2`, oppure da `A1` ad `A2`/`A3`). Le tracce video più alte (`V2`, `V3`) compaiono sopra quelle più basse (`V1`), mentre tutte le tracce audio suonano insieme!
3. **Aggiungere tracce vuote (`➕ Video` / `➕ Audio`):** usa i pulsanti nella barra della timeline per creare nuove tracce video/foto (fino a `V5`) o nuove tracce audio (fino a `A6`).
4. **Bordi Magnetici (`🧲 Magnete: ON / OFF` o tasto `M`):** quando è **ON**, le clip si agganciano magneticamente (con una linea guida gialla) alla testina rossa e ai bordi di inizio/fine di tutte le altre clip; quando è **OFF**, puoi spostare e tagliare liberamente al millisecondo.
5. **Accorciare o Allungare (Trim):** trascina le **maniglie sui bordi sinistro o destro** di qualsiasi clip:
   - Sui **Video e Audio:** accorcia l'inizio o la fine (taglio non distruttivo, puoi sempre riallungarlo fino alla durata originale del video!).
   - Sulle **Foto e Titoli:** puoi accorciarli (fino a 0.4s) o allungarli liberamente quanto vuoi (fino a 2 minuti)!
6. **Tagliare in due una clip (✂️ Taglia / Split):**
   - Sposta la **testina rossa** nel punto esatto in cui vuoi tagliare.
   - Seleziona la clip (oppure lascia la testina sopra la clip) e clicca **✂️ Taglia** (o premi il tasto **`S`**).
   - La clip (video, foto, titolo o audio) viene divisa in due pezzi indipendenti!
7. **Eliminare una clip (🗑️ Elimina):**
   - Clicca sulla clip per selezionarla (bordo giallo) e premi **🗑️ Elimina** (oppure il tasto **`Canc`** o **`Backspace`**).
   - *Nota:* eliminare una clip dalla timeline **non** cancella il file originale dalla Libreria Media, quindi puoi sempre riaggiungerlo!
8. **Zoom Timeline (`🔍 -` / `🔍 +`):** ingrandisce la timeline per tagli precisi o la rimpicciolisce per vedere tutto il film.

---

### 👯‍♀️ Collaborazione in Tempo Reale (Mac + Windows)
Quando entrambe le bambine sono collegate:
- **Barra di presenza in alto:** mostra chi è **online** (pallino verde) o **offline** (pallino grigio) e cosa sta facendo (es. *`🦋 Giulia online • sta modificando un titolo`*).
- **Evidenziazione sulla Timeline:** la clip che l'altra bambina ha selezionato appare circondata dal **suo colore** con un'etichetta con il suo nome e avatar sopra.
- **Aggiornamento istantaneo:** ogni clip aggiunta, spostata, tagliata, allungata o modificata appare subito sullo schermo dell'altra.
- **Consiglio per lavorare insieme:** se Sofia modifica un titolo e Giulia sistema i video, le modifiche non si sovrascrivono mai perché ogni clip viene salvata separatamente!

---

## 4. Scorciatoie da Tastiera e FAQ

### ⌨️ Scorciatoie da Tastiera (nell'Editor)
| Tasto | Azione |
| :--- | :--- |
| `Barra Spaziatrice` | Riproduci / Pausa (oppure Ferma & Salva durante il doppiaggio) |
| `S` | **✂️ Taglia** la clip alla posizione della testina |
| `M` | **🧲 Attiva / Disattiva** i bordi magnetici |
| `Canc` / `Backspace` | **🗑️ Elimina** la clip selezionata |
| `Esc` | Chiude la finestra attiva |

### ❓ Domande Frequenti (FAQ)
- **Perché in alto vedo "🟡 Modalità Locale PHP"?**  
  Significa che non hai ancora inserito le chiavi di Firebase Realtime Database in `admin.php`. L'app funziona comunque (si aggiorna ogni 1,8 secondi), ma per la sincronizzazione istantanea da casa a casa (Mac ↔ Windows) segui la Fase 1 in [README.md](README.md) e salva la `firebaseConfig` in `admin.php`.
- **Un video dal cellulare non si carica o dà errore:**  
  Controlla che il file sia sotto i 100 MB e in un formato supportato (`MP4`, `MOV`, `WebM`, `JPG`, `PNG`, `WebP`, `MP3`, `WAV`). In modalità PHP locale verifica anche i limiti `upload_max_filesize` e `post_max_size` del tuo hosting.
- **Ho dimenticato il PIN di una bambina:**  
  Entra in `admin.php` con la password genitore, vai alla Sezione 2, scrivi un nuovo PIN di 4–6 cifre e salva.
