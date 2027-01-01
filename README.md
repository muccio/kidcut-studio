# 🎬 KidCut Studio — Web App di Video Editing Collaborativo per Bambini

Una web application di montaggio **video, foto, audio e titoli collaborativo in tempo reale**, pensata per due bambine di 10 anni (macOS + Windows) con **Pannello Genitore/Admin protetto da PHP** e **Pagina di Upload Mobile via QR Code**.

Funziona su qualsiasi **hosting condiviso PHP** (senza Node.js e senza MySQL) e si collega a **Firebase Realtime Database** (piano gratuito Spark) + **Firebase Storage** (o, a scelta, archivio locale PHP `uploads/` a costo zero).

> 📖 **Cerchi la guida completa all'uso di tutte le funzioni (Admin, Upload da Cellulare, Editor, Titoli, Timeline e Collaborazione)?** Leggi **[TUTORIAL.md](TUTORIAL.md)**!

---

## Fase 1: Guida alla Configurazione di Firebase (e Archiviazione Media)

### Perché Firebase Storage invece di Google Drive per `<video>` e `<img>`?
- **Firebase Storage** (consigliato) genera URL di download diretti (`firebasestorage.googleapis.com/...`) che supportano nativamente HTTP Range Requests (necessarie per lo scrubbing/seeking fluido di `<video>`) e non hanno blocchi CORS o redirect di autenticazione OAuth che rompono `<video>` e `<img>` HTML5.
- **Google Drive** invece applica redirect, cookie di terze parti e limiti di banda sulle anteprime dirette: i browser moderni (Safari su macOS e Chrome su Windows) spesso bloccano la riproduzione dentro `<video>` o mostrano errori CORS.
- **Alternativa 100% gratuita senza carta di credito:** Nel Pannello Admin (`admin.php`) puoi anche scegliere **"Server PHP Locale (`uploads/`)"** per salvare foto e video direttamente sul tuo hosting PHP, continuando comunque a usare **Firebase Realtime Database (Spark gratuito)** per la sincronizzazione istantanea della timeline tra Mac e Windows!

### Passo 1 — Creare il progetto Firebase
1. Vai su [https://console.firebase.google.com/](https://console.firebase.google.com/) e accedi con l'account Google **`[INSERISCI_LA_TUA_EMAIL]`**.
2. Clicca **Aggiungi progetto** (es. nome: `kidcut-studio`).
3. Puoi disattivare Google Analytics (non serve) e cliccare **Crea progetto**.

### Passo 2 — Attivare Firebase Realtime Database (Piano Gratuito Spark)
1. Nel menu a sinistra clicca **Build → Realtime Database**.
2. Clicca **Crea database**.
3. Scegli la regione più vicina: **`europe-west1` (Belgio)** per la minima latenza dall'Italia.
4. Avvia in **Modalità bloccata**, poi vai nella scheda **Regole (Rules)** e incolla le regole di sicurezza del Passo 4 qui sotto.
5. Copia l'URL del database (es. `https://kidcut-studio-default-rtdb.europe-west1.firebasedatabase.app`).

### Passo 3 — Attivare Firebase Storage (Opzionale, se usi Storage Cloud)
1. Nel menu a sinistra clicca **Build → Storage** → **Inizia**.
2. Scegli la regione `europe-west1` e crea il bucket.
3. *(Nota: se Firebase richiede l'upgrade al piano Blaze per Storage e preferisci non inserire una carta, lascia pure Storage disattivato e seleziona **"Server PHP Locale (`uploads/`)"** in `admin.php`: l'app funzionerà comunque perfettamente in tempo reale tramite Realtime Database!)*

### Passo 4 — Regole di Sicurezza (Security Rules)

#### Realtime Database Rules (scheda *Rules*)
Limita la scrittura solo ai nodi previsti (`media`, `timeline`, `presence`) con validazione di base e dimensioni ragionevoli:

```json
{
  "rules": {
    "media": {
      ".read": true,
      "$mediaId": {
        ".write": true,
        ".validate": "newData.hasChildren(['id', 'type', 'name', 'url']) && newData.child('name').val().length <= 160"
      }
    },
    "timeline": {
      ".read": true,
      "tracks": {
        "$trackName": {
          ".validate": "$trackName === 'titles' || $trackName === 'visual' || $trackName === 'audio'",
          "$clipId": {
            ".write": true,
            ".validate": "!newData.exists() || (newData.hasChildren(['id', 'type', 'start', 'duration']) && newData.child('duration').val() >= 0.3 && newData.child('duration').val() <= 600)"
          }
        }
      }
    },
    "presence": {
      ".read": true,
      "$userId": {
        ".write": true
      }
    }
  }
}
```

#### Firebase Storage Rules (se usi Firebase Storage)
Limita i caricamenti solo a video, foto e audio fino a 100 MB:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /media/{fileName} {
      allow read: if true;
      allow write: if request.resource.size < 100 * 1024 * 1024
                   && (request.resource.contentType.matches('video/.*')
                       || request.resource.contentType.matches('image/.*')
                       || request.resource.contentType.matches('audio/.*'));
    }
  }
}
```

### Passo 5 — Ottenere le chiavi da inserire nel Pannello Admin
1. Nella Firebase Console clicca sull'ingranaggio ⚙️ accanto a **Panoramica del progetto → Impostazioni progetto**.
2. Scorri fino a **Le tue app**, clicca sull'icona **Web (`</>`)**, dai un nome (es. `KidCut Web`) e registra l'app.
3. Copia il blocco `const firebaseConfig = { ... };`.
4. Apri `admin.php` sul tuo sito, incolla quel blocco nel riquadro **"⚡ Incolla veloce da Firebase Console"**, clicca **Compila automaticamente** e poi **💾 Salva Credenziali Cloud**.

---

## Fase 2: Struttura dei Dati (JSON)

### A. Profili e Credenziali (Lato Server — `config/settings.json`, protetto da `.htaccess`)
I PIN delle bambine e la password Admin sono salvati **solo come hash bcrypt** sul server PHP e non vengono mai inviati al browser:

```json
{
  "adminPasswordHash": "$2y$10$...",
  "projectTitle": "Il Nostro Film",
  "storageMode": "firebase_storage",
  "firebase": {
    "apiKey": "AIza...",
    "authDomain": "kidcut-studio.firebaseapp.com",
    "databaseURL": "https://kidcut-studio-default-rtdb.europe-west1.firebasedatabase.app",
    "projectId": "kidcut-studio",
    "storageBucket": "kidcut-studio.firebasestorage.app",
    "appId": "1:123456:web:abcdef"
  },
  "kids": [
    { "id": "kid_1", "name": "Sofia", "avatar": "🦄", "color": "#ff4d94", "pinHash": "$2y$10$..." },
    { "id": "kid_2", "name": "Giulia", "avatar": "🦋", "color": "#00b4d8", "pinHash": "$2y$10$..." }
  ]
}
```

### B. Stato Real-Time su Firebase Realtime Database

```json
{
  "media": {
    "m_1735700001_ab12c": {
      "id": "m_1735700001_ab12c",
      "type": "video",
      "name": "vacanza_mare.mp4",
      "url": "https://firebasestorage.googleapis.com/...",
      "thumbnailUrl": "data:image/jpeg;base64,...",
      "duration": 12.4,
      "uploadedBy": "kid_1",
      "uploadedByName": "Sofia",
      "uploadedByColor": "#ff4d94",
      "createdAt": 1735700001000
    },
    "m_1735700055_xy98z": {
      "id": "m_1735700055_xy98z",
      "type": "image",
      "name": "foto_gatto.jpg",
      "url": "https://firebasestorage.googleapis.com/...",
      "thumbnailUrl": "data:image/jpeg;base64,...",
      "duration": 4,
      "uploadedBy": "kid_2",
      "uploadedByName": "Giulia",
      "uploadedByColor": "#00b4d8",
      "createdAt": 1735700055000
    }
  },
  "timeline": {
    "tracks": {
      "titles": {
        "t_1735700100_a1b2": {
          "id": "t_1735700100_a1b2",
          "type": "title",
          "start": 0.5,
          "duration": 3.0,
          "text": "Le Nostre Vacanze ✨",
          "color": "#ffe066",
          "font": "'Fredoka', sans-serif",
          "size": "lg",
          "position": "center",
          "bgStyle": "pill",
          "updatedAt": 1735700105000,
          "updatedBy": "kid_1"
        }
      },
      "visual": {
        "c_1735700110_v1": {
          "id": "c_1735700110_v1",
          "mediaId": "m_1735700001_ab12c",
          "type": "video",
          "name": "vacanza_mare.mp4",
          "start": 0,
          "duration": 8.0,
          "trimStart": 1.0,
          "trimEnd": 9.0,
          "sourceDuration": 12.4,
          "updatedAt": 1735700112000,
          "updatedBy": "kid_1"
        },
        "c_1735700120_img1": {
          "id": "c_1735700120_img1",
          "mediaId": "m_1735700055_xy98z",
          "type": "image",
          "name": "foto_gatto.jpg",
          "start": 8.0,
          "duration": 4.0,
          "trimStart": 0,
          "trimEnd": 4.0,
          "sourceDuration": 4.0,
          "updatedAt": 1735700121000,
          "updatedBy": "kid_2"
        }
      },
      "audio": {}
    }
  },
  "presence": {
    "kid_1": {
      "userId": "kid_1",
      "name": "Sofia",
      "avatar": "🦄",
      "color": "#ff4d94",
      "online": true,
      "selectedClipId": "t_1735700100_a1b2",
      "selectedTrack": "titles",
      "activity": "sta modificando un titolo",
      "lastSeen": 1735700150000
    }
  }
}
```

---

## Fase 3: File dell'Applicazione

| File | Descrizione |
| :--- | :--- |
| `index.php` | Editor collaborativo desktop (Mac & Windows): login bambine, libreria media con upload da PC, player unificato Video+Foto+Audio+Titoli, ispettore titoli, timeline multi-traccia e dialog QR Code. |
| `upload.php` | Pagina mobile-friendly per smartphone: login rapido con PIN, caricamento da galleria o fotocamera di video/foto/audio con anteprima e barra di progresso. |
| `admin.php` | Pannello Genitore/Admin protetto da password PHP + CSRF: gestione credenziali Firebase, scelta storage, configurazione profili delle 2 bambine e QR Code. |
| `api.php` | Backend JSON PHP: autenticazione PIN bambine, rilascio protetto config Firebase post-login, upload media locale (`uploads/`) e sync fallback locale. |
| `includes/config.php` | Libreria PHP per sessioni sicure, CSRF, lettura/scrittura atomica di `config/settings.json` e stato locale. |
| `app.js` | Motore JavaScript Vanilla dell'editor: Firebase RTDB/Storage, drag & drop, trim differenziato (video/audio vs foto/titoli), taglio (split), player sincronizzato e presenza live. |
| `style.css` | Foglio di stile moderno, giocoso, accessibile e responsive. |
| `.htaccess` + `config/.htaccess` + `data/.htaccess` + `uploads/.htaccess` | Protezione Apache dei file JSON/credenziali e blocco esecuzione script nella cartella `uploads/`. |

---

## Fase 4: Deploy via FTP e Test Completo

### 1. Caricamento sul Server Condiviso PHP (via FTP / FileZilla)
1. Carica l'intera cartella `kidcut-studio/` nella root del tuo sito (es. `public_html/kidcut/`).
2. Verifica che i file `.htaccess` siano stati caricati (in FileZilla attiva *Server → Forza visualizzazione file nascosti*).
3. Assicurati che PHP abbia permessi di scrittura (`755` o `775`) sulle cartelle `config/`, `data/` e `uploads/`.
4. **Test di sicurezza `.htaccess`:** prova ad aprire nel browser `https://tuosito.it/kidcut/config/settings.json` — il server deve rispondere **403 Forbidden** (accesso negato).

### 2. Primo Accesso Amministratore
1. Apri `https://tuosito.it/kidcut/admin.php`.
2. Al primo avvio ti verrà chiesto di **creare la password Amministratore**.
3. Una volta dentro:
   - Incolla la configurazione `firebaseConfig` nella Sezione 1 e salva.
   - Personalizza i nomi, avatar, colori e PIN delle due bambine nella Sezione 2 (i PIN predefiniti iniziali sono `1234` e `5678`).
   - Copia o stampa il **QR Code** della Sezione 3 per i loro cellulari.

### 3. Test del Flusso Completo
1. **Upload da Cellulare:** Inquadra il QR Code dallo smartphone → accedi con il profilo della prima bambina → carica 1 foto e 1 breve video. Vedrai la barra di progresso e la miniatura apparire subito.
2. **Collaborazione su 2 Browser (Mac + Windows, oppure 2 finestre in incognito):**
   - Finestra 1: apri `index.php` ed entra come **Sofia** (PIN `1234`).
   - Finestra 2: apri `index.php` ed entra come **Giulia** (PIN `5678`).
   - In alto compariranno entrambi gli indicatori **online** con il rispettivo colore.
   - Aggiungi il video e la foto alla timeline dalla libreria, clicca **✨ Aggiungi Titolo**, scrivi un testo e cambia colore/font/posizione.
   - Trascina i bordi della foto e del titolo per allungarli, poi sposta la testina rossa e clicca **✂️ Taglia**.
   - Osserva come ogni spostamento, selezione e modifica del titolo si rifletta in tempo reale sull'altro schermo con il badge colorato dell'altra bambina!
