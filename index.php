<?php
/**
 * KidCut Studio - Editor Video, Foto e Titoli Collaborativo (Mac & Windows)
 *
 * Interfaccia principale per le due bambine:
 * - Login semplice con profilo e PIN
 * - Libreria media (Video, Foto, Audio) con upload dal PC e sincronizzazione da cellulare
 * - Player unificato Video + Foto + Audio + Titoli in sovraimpressione
 * - Timeline multi-traccia (Titoli, Video/Foto, Audio) con Cut, Trim, Drag & Drop
 * - Collaborazione in tempo reale via Firebase Realtime Database + indicatore di presenza
 */

declare(strict_types=1);
require_once __DIR__ . '/includes/config.php';
start_secure_session();
$config = load_config();
?>
<!DOCTYPE html>
<html lang="it">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= h($config['projectTitle'] ?? 'KidCut Studio') ?> — KidCut Studio</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Comic+Neue:wght@700&family=Courier+Prime:wght@700&family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css">
</head>
<body class="page-editor">

    <!-- SCHERMATA DI LOGIN BAMBINE -->
    <main id="editor-login-screen" class="login-backdrop">
        <section class="card login-card" aria-labelledby="ed-login-title">
            <div class="login-hero">
                <span class="hero-emoji" aria-hidden="true">🎬✨</span>
                <h1 id="ed-login-title"><?= h($config['projectTitle'] ?? 'KidCut Studio') ?></h1>
                <p class="muted">Scegli il tuo profilo per iniziare a montare insieme!</p>
            </div>

            <div id="editor-profile-grid" class="profile-grid" role="radiogroup" aria-label="Scegli il tuo profilo"></div>

            <form id="editor-login-form" class="stack-form" hidden>
                <div class="field">
                    <label for="editor-pin">Inserisci il tuo PIN segreto</label>
                    <input type="password" id="editor-pin" name="pin" inputmode="numeric" pattern="\d{4,6}" autocomplete="one-time-code" enterkeyhint="done" placeholder="Es. 1234" required>
                </div>
                <p id="editor-login-error" class="form-error" role="alert" aria-live="assertive" hidden></p>
                <button type="submit" class="btn btn-primary btn-xl">🚀 Apri l'Editor!</button>
            </form>

            <footer class="login-footer">
                <a href="upload.php" class="text-link">📱 Carica da Cellulare</a>
                <span aria-hidden="true">•</span>
                <a href="admin.php" class="text-link">⚙️ Area Genitore / Admin</a>
            </footer>
        </section>
    </main>

    <!-- INTERFACCIA PRINCIPALE EDITOR COLLABORATIVO -->
    <div id="editor-shell" class="editor-shell" hidden>
        <!-- TOPBAR -->
        <header class="editor-topbar">
            <div class="topbar-left">
                <span class="logo-badge" aria-hidden="true">🎬</span>
                <div>
                    <h1 id="project-title-heading" class="topbar-title"><?= h($config['projectTitle'] ?? 'Il Nostro Film') ?></h1>
                    <span id="sync-status-badge" class="sync-badge">Connessione...</span>
                </div>
            </div>

            <!-- PRESENZA COLLABORATIVA IN TEMPO REALE -->
            <div id="presence-bar" class="presence-bar" aria-live="polite" aria-label="Utenti online"></div>

            <div class="topbar-actions">
                <button type="button" id="btn-open-export" class="btn btn-primary btn-sm">🎬 Esporta Video</button>
                <button type="button" id="btn-open-qr" class="btn btn-secondary btn-sm">📱 Carica da Cellulare</button>
                <button type="button" id="btn-editor-logout" class="btn btn-danger-outline btn-sm">Esci</button>
            </div>
        </header>

        <!-- AREA SUPERIORE: LIBRERIA + PLAYER + ISPETTORE TITOLI/CLIP -->
        <div class="workspace-upper">
            <!-- COLONNA SINISTRA: LIBRERIA MEDIA -->
            <aside class="panel panel-media" aria-labelledby="media-panel-title">
                <div class="panel-header">
                    <h2 id="media-panel-title">📁 Libreria Media</h2>
                    <button type="button" id="btn-new-title-top" class="btn btn-title btn-sm">✨ Aggiungi Titolo</button>
                </div>

                <!-- Upload diretto dal PC (Drag & Drop + Pulsante) -->
                <div id="pc-dropzone" class="pc-dropzone">
                    <input type="file" id="pc-file-input" class="visually-hidden" accept="video/*,image/*,audio/*" multiple>
                    <button type="button" id="btn-pc-upload" class="btn btn-primary btn-block">⬆️ Carica Video / Foto dal PC</button>
                    <span class="dropzone-hint">oppure trascina qui video, foto o musica</span>
                </div>

                <div id="pc-upload-queue" class="pc-upload-queue" aria-live="polite"></div>

                <!-- Filtri libreria -->
                <div class="media-filters" role="tablist" aria-label="Filtra media per tipo">
                    <button type="button" class="filter-chip is-active" data-filter="all" role="tab" aria-selected="true">Tutti</button>
                    <button type="button" class="filter-chip" data-filter="video" role="tab" aria-selected="false">🎬 Video</button>
                    <button type="button" class="filter-chip" data-filter="image" role="tab" aria-selected="false">🖼️ Foto</button>
                    <button type="button" class="filter-chip" data-filter="audio" role="tab" aria-selected="false">🎵 Audio</button>
                </div>

                <!-- Griglia file caricati -->
                <div id="media-library-list" class="media-grid">
                    <p class="empty-msg">Nessun file ancora! Carica video o foto dal PC o dal cellulare.</p>
                </div>
            </aside>

            <!-- COLONNA CENTRALE: PLAYER UNIFICATO -->
            <section class="panel panel-player" aria-label="Anteprima video">
                <div class="stage-wrapper">
                    <div id="preview-stage" class="preview-stage">
                        <video id="preview-video" playsinline preload="auto" crossorigin="anonymous" hidden></video>
                        <img id="preview-image" alt="Anteprima foto sulla timeline" crossorigin="anonymous" hidden>
                        <audio id="preview-audio" preload="auto" crossorigin="anonymous"></audio>
                        <audio id="preview-audio-2" preload="auto" crossorigin="anonymous"></audio>

                        <div id="preview-empty" class="preview-empty">
                            <span aria-hidden="true">🎞️</span>
                            <p>Trascina un video, una foto o un titolo sulla timeline!</p>
                        </div>

                        <!-- Layer Titoli in Sovraimpressione -->
                        <div id="preview-title-overlay" class="preview-title-overlay pos-center" hidden>
                            <span id="preview-title-text" class="preview-title-text"></span>
                        </div>
                    </div>
                </div>

                <!-- Controlli Player -->
                <div class="transport-bar">
                    <div class="transport-buttons">
                        <button type="button" id="btn-rewind" class="btn-transport" title="Torna all'inizio" aria-label="Torna all'inizio">⏮️</button>
                        <button type="button" id="btn-step-back" class="btn-transport" title="Indietro di 1 secondo" aria-label="Indietro di 1 secondo">⏪</button>
                        <button type="button" id="btn-play-pause" class="btn-transport btn-play" title="Riproduci / Pausa (Barra Spaziatrice)" aria-label="Riproduci o metti in pausa">▶️</button>
                        <button type="button" id="btn-step-fwd" class="btn-transport" title="Avanti di 1 secondo" aria-label="Avanti di 1 secondo">⏩</button>
                    </div>
                    <div class="volume-control">
                        <button type="button" id="btn-mute" class="btn-transport btn-mute" title="Attiva / Disattiva audio" aria-label="Attiva o disattiva audio" aria-pressed="false">🔊</button>
                        <input type="range" id="volume-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume audio">
                    </div>
                    <div class="timecode-box" aria-label="Tempo corrente">
                        <span id="timecode-current">00:00.0</span>
                        <span class="timecode-sep">/</span>
                        <span id="timecode-total">00:00.0</span>
                    </div>
                </div>
            </section>

            <!-- COLONNA DESTRA: ISPETTORE TITOLI E CLIP -->
            <aside class="panel panel-inspector" aria-labelledby="inspector-heading">
                <div class="panel-header">
                    <h2 id="inspector-heading">🎨 Proprietà</h2>
                </div>

                <!-- Stato vuoto -->
                <div id="inspector-empty" class="inspector-empty">
                    <p>👆 Clicca una clip sulla timeline per modificarla.</p>
                    <ul class="tips-list">
                        <li><strong>Video &amp; Foto:</strong> trascina i bordi per accorciare o allungare.</li>
                        <li><strong>Titoli:</strong> cambia testo, colore, font e posizione in diretta!</li>
                        <li><strong>Taglia (✂️):</strong> sposta la linea rossa e clicca Taglia.</li>
                    </ul>
                </div>

                <!-- Editor Titoli -->
                <form id="title-inspector" class="inspector-form" hidden>
                    <div class="field">
                        <label for="title-text-input">✏️ Testo del Titolo</label>
                        <textarea id="title-text-input" rows="2" maxlength="120" placeholder="Scrivi qui il tuo titolo!"></textarea>
                    </div>

                    <div class="field">
                        <label>🎨 Colore del Testo</label>
                        <div class="swatch-row" id="title-color-swatches">
                            <button type="button" class="swatch" data-color="#ffffff" style="background:#ffffff" aria-label="Bianco"></button>
                            <button type="button" class="swatch" data-color="#ffe066" style="background:#ffe066" aria-label="Giallo"></button>
                            <button type="button" class="swatch" data-color="#ff6b9d" style="background:#ff6b9d" aria-label="Rosa"></button>
                            <button type="button" class="swatch" data-color="#4cc9f0" style="background:#4cc9f0" aria-label="Azzurro"></button>
                            <button type="button" class="swatch" data-color="#70e000" style="background:#70e000" aria-label="Verde lime"></button>
                            <button type="button" class="swatch" data-color="#ff9f1c" style="background:#ff9f1c" aria-label="Arancione"></button>
                            <button type="button" class="swatch" data-color="#c77dff" style="background:#c77dff" aria-label="Viola"></button>
                            <button type="button" class="swatch" data-color="#1e1b4b" style="background:#1e1b4b" aria-label="Blu scuro"></button>
                            <input type="color" id="title-color-picker" value="#ffffff" aria-label="Scegli un altro colore">
                        </div>
                    </div>

                    <div class="field">
                        <label for="title-font-select">🔤 Stile Carattere (Font)</label>
                        <select id="title-font-select">
                            <option value="'Fredoka', sans-serif">Fredoka (Arrotondato)</option>
                            <option value="'Baloo 2', cursive">Baloo (Cicciotto)</option>
                            <option value="'Comic Neue', cursive">Comic (Fumetto)</option>
                            <option value="'Nunito', sans-serif">Nunito (Pulito)</option>
                            <option value="'Courier Prime', monospace">Macchina da scrivere</option>
                        </select>
                    </div>

                    <fieldset class="compact-fieldset">
                        <legend>📏 Dimensione</legend>
                        <div class="segmented" id="title-size-group">
                            <label><input type="radio" name="title_size" value="sm"><span>Piccolo</span></label>
                            <label><input type="radio" name="title_size" value="md" checked><span>Medio</span></label>
                            <label><input type="radio" name="title_size" value="lg"><span>Grande</span></label>
                            <label><input type="radio" name="title_size" value="xl"><span>Gigante</span></label>
                        </div>
                    </fieldset>

                    <fieldset class="compact-fieldset">
                        <legend>📍 Posizione sullo schermo</legend>
                        <div class="segmented" id="title-pos-group">
                            <label><input type="radio" name="title_pos" value="top"><span>⬆️ Alto</span></label>
                            <label><input type="radio" name="title_pos" value="center" checked><span>⏺️ Centro</span></label>
                            <label><input type="radio" name="title_pos" value="bottom"><span>⬇️ Basso</span></label>
                        </div>
                    </fieldset>

                    <fieldset class="compact-fieldset">
                        <legend>🖼️ Sfondo Titolo</legend>
                        <div class="segmented" id="title-bg-group">
                            <label><input type="radio" name="title_bg" value="none" checked><span>Nessuno</span></label>
                            <label><input type="radio" name="title_bg" value="pill"><span>Fumetto</span></label>
                            <label><input type="radio" name="title_bg" value="full"><span>Schermo</span></label>
                        </div>
                    </fieldset>

                    <div class="inspector-meta" id="title-meta-info"></div>
                </form>

                <!-- Ispettore Clip Video/Foto/Audio -->
                <div id="clip-inspector" class="inspector-form" hidden>
                    <div class="clip-info-card">
                        <span id="clip-info-badge" class="type-pill"></span>
                        <h3 id="clip-info-name"></h3>
                        <dl class="meta-dl">
                            <div><dt>Inizio</dt><dd id="clip-info-start">0.0s</dd></div>
                            <div><dt>Durata</dt><dd id="clip-info-dur">0.0s</dd></div>
                            <div id="clip-info-trim-row"><dt>Taglio interno</dt><dd id="clip-info-trim">0.0s – 0.0s</dd></div>
                        </dl>
                    </div>
                    <div class="inspector-actions">
                        <button type="button" id="btn-inspector-extract-audio" class="btn btn-secondary btn-block" hidden>🔊 Estrai Audio su Traccia A1</button>
                        <button type="button" id="btn-inspector-split" class="btn btn-secondary btn-block">✂️ Taglia alla testina</button>
                        <button type="button" id="btn-inspector-delete" class="btn btn-danger btn-block">🗑️ Elimina Clip</button>
                    </div>
                </div>
            </aside>
        </div>

        <!-- AREA INFERIORE: TOOLBAR + TIMELINE MULTI-TRACCIA -->
        <section class="timeline-section" aria-label="Timeline multi-traccia">
            <div class="timeline-toolbar">
                <div class="toolbar-group">
                    <button type="button" id="btn-tool-split" class="btn btn-tool btn-tool-cut" title="Taglia la clip selezionata nel punto della testina (S)">✂️ Taglia</button>
                    <button type="button" id="btn-tool-delete" class="btn btn-tool btn-tool-del" title="Elimina la clip selezionata (Canc)">🗑️ Elimina</button>
                    <button type="button" id="btn-tool-add-title" class="btn btn-tool btn-tool-title" title="Aggiungi un nuovo titolo alla posizione della testina">✨ + Titolo</button>
                    <button type="button" id="btn-tool-record" class="btn btn-tool btn-tool-rec" title="Registra la tua voce mentre gira il video (doppiaggio)">🎙️ Doppiaggio (REC)</button>
                </div>

                <div class="toolbar-hint" id="timeline-status-msg" role="status" aria-live="polite">
                    Trascina le clip per spostarle • Trascina i bordi per allungare o accorciare
                </div>

                <div class="toolbar-group">
                    <button type="button" id="btn-zoom-out" class="btn btn-secondary btn-sm" aria-label="Riduci zoom timeline">🔍 -</button>
                    <span id="zoom-label" class="zoom-label">40 px/s</span>
                    <button type="button" id="btn-zoom-in" class="btn btn-secondary btn-sm" aria-label="Aumenta zoom timeline">🔍 +</button>
                </div>
            </div>

            <!-- BARRA DOPPIAGGIO DAL VIVO (visibile durante la registrazione) -->
            <div id="dubbing-bar" class="dubbing-bar" hidden>
                <div class="dub-info">
                    <span class="dub-dot" aria-hidden="true"></span>
                    <strong>DOPPIAGGIO IN CORSO</strong>
                    <span id="dub-timer" class="dub-timer">00:00</span>
                    <div class="dub-meter" aria-hidden="true"><div id="dub-meter-fill" class="dub-meter-fill"></div></div>
                </div>
                <div class="dub-actions">
                    <label class="dub-mute-toggle">
                        <input type="checkbox" id="dub-mute-bg" checked>
                        <span>🔇 Silenzia audio sotto (evita eco)</span>
                    </label>
                    <button type="button" id="btn-dub-stop" class="btn btn-primary btn-sm">⏹️ Ferma &amp; Salva</button>
                    <button type="button" id="btn-dub-cancel" class="btn btn-danger-outline btn-sm">✖️ Annulla</button>
                </div>
            </div>

            <div class="timeline-body">
                <!-- Intestazioni tracce fisse a sinistra -->
                <div class="track-headers" aria-hidden="true">
                    <div class="ruler-corner">Tempo</div>
                    <div class="track-header th-titles">
                        <span>✨ Titoli</span>
                        <small>Overlay</small>
                    </div>
                    <div class="track-header th-visual">
                        <span>🎬 Video &amp; Foto</span>
                        <small>Immagini</small>
                    </div>
                    <div class="track-header th-audio">
                        <span>🔊 Audio Video</span>
                        <small>Traccia A1</small>
                    </div>
                    <div class="track-header th-audio-2">
                        <span>🎙️ Voce / Musica</span>
                        <small>Traccia A2</small>
                    </div>
                </div>

                <!-- Area scrollabile delle tracce -->
                <div id="timeline-scroll" class="timeline-scroll">
                    <div id="timeline-canvas" class="timeline-canvas">
                        <!-- Righello temporale -->
                        <div id="timeline-ruler" class="timeline-ruler" role="slider" aria-label="Posizione testina sulla timeline" aria-valuemin="0" aria-valuenow="0" tabindex="0"></div>

                        <!-- Tracce -->
                        <div id="track-titles" class="track-lane lane-titles" data-track="titles" aria-label="Traccia Titoli"></div>
                        <div id="track-visual" class="track-lane lane-visual" data-track="visual" aria-label="Traccia Video e Foto"></div>
                        <div id="track-audio" class="track-lane lane-audio" data-track="audio" data-lane="0" aria-label="Traccia Audio Video A1"></div>
                        <div id="track-audio-2" class="track-lane lane-audio-2" data-track="audio" data-lane="1" aria-label="Traccia Voce e Musica A2"></div>

                        <!-- Testina di riproduzione (Playhead) -->
                        <div id="timeline-playhead" class="timeline-playhead" aria-hidden="true">
                            <div class="playhead-head"></div>
                            <div class="playhead-line"></div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    </div>

    <!-- DIALOG NATIVO QR CODE UPLOAD DA CELLULARE -->
    <dialog id="qr-dialog" class="modal-dialog" closedby="any" aria-labelledby="qr-dialog-title">
        <div class="dialog-header">
            <h1 id="qr-dialog-title">📱 Carica Video e Foto dal Cellulare</h1>
            <form method="dialog">
                <button type="submit" class="btn-icon" aria-label="Chiudi finestra" autofocus>✖️</button>
            </form>
        </div>
        <div class="dialog-body">
            <p class="muted">Inquadra questo QR Code con la fotocamera del telefono: i video e le foto appariranno subito nella libreria!</p>
            <div class="qr-box">
                <div id="editor-qrcode"></div>
            </div>
            <p class="qr-url-text" id="editor-qr-url"></p>
        </div>
        <form method="dialog" class="dialog-footer">
            <button type="submit" class="btn btn-primary">Chiudi</button>
        </form>
    </dialog>

    <!-- DIALOG NATIVO ESPORTAZIONE VIDEO COMPLETO -->
    <dialog id="export-dialog" class="modal-dialog export-dialog" closedby="closerequest" aria-labelledby="export-dialog-title">
        <div class="dialog-header">
            <h1 id="export-dialog-title">🎬 Esporta il Video Completo</h1>
            <button type="button" id="btn-export-close" class="btn-icon" aria-label="Chiudi finestra esportazione">✖️</button>
        </div>
        <div class="dialog-body export-body">
            <p class="muted">Unisce tutti i <strong>video, foto, titoli e tracce audio (A1 + A2)</strong> in un unico file video da scaricare sul computer.</p>

            <div id="export-settings" class="stack-form">
                <div class="field">
                    <label for="export-filename">Nome del file video</label>
                    <input type="text" id="export-filename" maxlength="60" value="Il_Nostro_Film">
                </div>
                <div class="field">
                    <label for="export-resolution">Qualità video</label>
                    <select id="export-resolution">
                        <option value="1280x720" selected>HD 720p (1280×720 — Veloce e consigliata)</option>
                        <option value="1920x1080">Full HD 1080p (1920×1080 — Alta qualità)</option>
                    </select>
                </div>
            </div>

            <div id="export-progress-wrap" class="export-progress-wrap" hidden>
                <canvas id="export-canvas" class="export-preview-canvas" width="1280" height="720"></canvas>
                <progress id="export-progress" max="100" value="0"></progress>
                <p id="export-status" class="export-status" role="status" aria-live="polite">Preparazione...</p>
            </div>

            <div id="export-done-wrap" class="export-done-wrap" hidden>
                <p class="alert alert-success">✅ Video esportato con successo! Clicca qui sotto se il download non è partito da solo.</p>
                <a id="export-download-link" class="btn btn-primary btn-block" download>⬇️ Scarica il Video</a>
            </div>
        </div>
        <div class="dialog-footer rec-footer">
            <button type="button" id="btn-export-cancel" class="btn btn-secondary">Chiudi</button>
            <button type="button" id="btn-export-start" class="btn btn-primary" autofocus>🚀 Avvia Esportazione</button>
        </div>
    </dialog>

    <!-- Librerie leggere via CDN: QRCode + Firebase v10 compat -->
    <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-storage-compat.js"></script>
    <script src="app.js"></script>
</body>
</html>
