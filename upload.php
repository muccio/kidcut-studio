<?php
/**
 * KidCut Studio - Pagina di Upload da Cellulare (Mobile-Friendly)
 *
 * Ottimizzata per smartphone (iOS / Android):
 * - Accesso rapido con Avatar + PIN
 * - Caricamento multiplo di Video, Foto e Audio dalla galleria o dalla fotocamera
 * - Anteprima (thumbnail) e barra di progresso chiara
 * - Sincronizzazione immediata nella libreria dell'Editor Collaborativo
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
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>Carica dal Cellulare — <?= h($config['projectTitle'] ?? 'KidCut Studio') ?></title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css">
</head>
<body class="page-upload">
    <header class="mobile-header">
        <div class="brand-mini">
            <span aria-hidden="true">📱</span>
            <h1>KidCut Upload</h1>
        </div>
        <div id="mobile-user-bar" class="mobile-user-bar" hidden>
            <span id="mobile-user-badge" class="user-chip"></span>
            <button type="button" id="btn-mobile-logout" class="btn btn-sm btn-secondary">Esci</button>
        </div>
    </header>

    <main class="mobile-container">
        <!-- SCHERMATA 1: LOGIN BAMBINA -->
        <section id="mobile-login-screen" class="card mobile-card" aria-labelledby="m-login-title">
            <h2 id="m-login-title">👋 Chi sta caricando?</h2>
            <p class="muted">Tocca il tuo profilo e inserisci il tuo PIN segreto.</p>

            <div id="mobile-profile-grid" class="profile-grid" role="radiogroup" aria-label="Scegli il tuo profilo"></div>

            <form id="mobile-login-form" class="stack-form" hidden>
                <div class="field">
                    <label for="mobile-pin">Il tuo PIN</label>
                    <input type="password" id="mobile-pin" name="pin" inputmode="numeric" pattern="\d{4,6}" autocomplete="one-time-code" enterkeyhint="done" placeholder="Es. 1234" required>
                </div>
                <p id="mobile-login-error" class="form-error" role="alert" aria-live="assertive" hidden></p>
                <button type="submit" class="btn btn-primary btn-xl">🚀 Entra e Carica</button>
            </form>
        </section>

        <!-- SCHERMATA 2: UPLOAD VIDEO E FOTO -->
        <section id="mobile-upload-screen" class="mobile-stack" hidden>
            <div class="card mobile-card">
                <h2>🎬 Invia Video o Foto all'Editor</h2>
                <p class="muted">I file appariranno subito nella libreria condivisa su Mac e Windows!</p>

                <!-- Input nascosti accessibili -->
                <input type="file" id="input-gallery" class="visually-hidden" accept="video/*,image/*,audio/*" multiple>
                <input type="file" id="input-camera" class="visually-hidden" accept="video/*,image/*" capture="environment">

                <div class="mobile-action-grid">
                    <button type="button" id="btn-pick-gallery" class="btn-big-tile tile-purple">
                        <span class="tile-emoji" aria-hidden="true">🖼️</span>
                        <span class="tile-label">Scegli dalla Galleria</span>
                        <small>Video, Foto o Audio (anche più file)</small>
                    </button>

                    <button type="button" id="btn-pick-camera" class="btn-big-tile tile-pink">
                        <span class="tile-emoji" aria-hidden="true">📸</span>
                        <span class="tile-label">Scatta o Registra</span>
                        <small>Usa la fotocamera del telefono</small>
                    </button>
                </div>

                <!-- Coda di caricamento con anteprima e barra di progresso -->
                <div id="upload-queue" class="upload-queue" aria-live="polite"></div>
            </div>

            <!-- Ultimi file caricati -->
            <div class="card mobile-card">
                <div class="card-head-row">
                    <h3>☁️ File già nella Libreria</h3>
                    <span id="mobile-media-count" class="badge">0</span>
                </div>
                <div id="mobile-recent-list" class="mobile-recent-grid">
                    <p class="muted">Nessun file caricato ancora.</p>
                </div>
            </div>

            <div class="mobile-footer-link">
                <a href="index.php" class="btn btn-secondary">🎞️ Apri l'Editor Completo</a>
            </div>
        </section>
    </main>

    <!-- Firebase SDK (compat v10 via CDN - caricato solo se necessario) -->
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-storage-compat.js"></script>

    <script>
    (function () {
        'use strict';

        const state = {
            session: null,
            selectedProfileId: null,
            db: null,
            storage: null,
            pollTimer: null,
        };

        const loginScreen = document.getElementById('mobile-login-screen');
        const uploadScreen = document.getElementById('mobile-upload-screen');
        const profileGrid = document.getElementById('mobile-profile-grid');
        const loginForm = document.getElementById('mobile-login-form');
        const pinInput = document.getElementById('mobile-pin');
        const loginError = document.getElementById('mobile-login-error');
        const userBar = document.getElementById('mobile-user-bar');
        const userBadge = document.getElementById('mobile-user-badge');
        const logoutBtn = document.getElementById('btn-mobile-logout');
        const inputGallery = document.getElementById('input-gallery');
        const inputCamera = document.getElementById('input-camera');
        const uploadQueue = document.getElementById('upload-queue');
        const recentList = document.getElementById('mobile-recent-list');
        const mediaCount = document.getElementById('mobile-media-count');

        async function init() {
            const res = await fetch('api.php?action=session');
            const data = await res.json();
            if (data.authenticated) {
                enterUploadMode(data);
            } else {
                renderProfiles(data.profiles || []);
            }
        }

        function renderProfiles(profiles) {
            profileGrid.textContent = '';
            profiles.forEach((p) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'profile-card';
                btn.style.setProperty('--kid-color', p.color);
                btn.setAttribute('role', 'radio');
                btn.setAttribute('aria-checked', 'false');

                const avatar = document.createElement('span');
                avatar.className = 'profile-avatar';
                avatar.textContent = p.avatar;

                const name = document.createElement('span');
                name.className = 'profile-name';
                name.textContent = p.name;

                btn.append(avatar, name);
                btn.addEventListener('click', () => {
                    state.selectedProfileId = p.id;
                    profileGrid.querySelectorAll('.profile-card').forEach((el) => {
                        el.classList.remove('is-selected');
                        el.setAttribute('aria-checked', 'false');
                    });
                    btn.classList.add('is-selected');
                    btn.setAttribute('aria-checked', 'true');
                    loginForm.hidden = false;
                    loginError.hidden = true;
                    pinInput.value = '';
                    pinInput.focus();
                });
                profileGrid.appendChild(btn);
            });
        }

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!state.selectedProfileId) return;
            loginError.hidden = true;

            try {
                const res = await fetch('api.php?action=kid_login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        profileId: state.selectedProfileId,
                        pin: pinInput.value.trim(),
                    }),
                });
                const data = await res.json();
                if (!res.ok) {
                    loginError.textContent = data.error || 'PIN errato!';
                    loginError.hidden = false;
                    pinInput.select();
                    return;
                }
                enterUploadMode(data);
            } catch {
                loginError.textContent = 'Errore di connessione al server.';
                loginError.hidden = false;
            }
        });

        logoutBtn.addEventListener('click', async () => {
            await fetch('api.php?action=kid_logout', { method: 'POST' });
            if (state.pollTimer) clearInterval(state.pollTimer);
            location.reload();
        });

        function enterUploadMode(session) {
            state.session = session;
            loginScreen.hidden = true;
            uploadScreen.hidden = false;
            userBar.hidden = false;
            userBadge.textContent = `${session.user.avatar} ${session.user.name}`;
            userBadge.style.setProperty('--kid-color', session.user.color);

            if (session.syncMode === 'firebase' && session.firebaseConfig && typeof firebase !== 'undefined') {
                if (!firebase.apps.length) {
                    firebase.initializeApp(session.firebaseConfig);
                }
                state.db = firebase.database();
                if (session.storageMode === 'firebase_storage') {
                    state.storage = firebase.storage();
                }
                state.db.ref('media').on('value', (snap) => {
                    renderRecentMedia(snap.val() || {});
                });
            } else {
                const fetchLocal = async () => {
                    try {
                        const r = await fetch('api.php?action=local_state');
                        if (r.ok) {
                            const st = await r.json();
                            renderRecentMedia(st.media || {});
                        }
                    } catch { /* ignore */ }
                };
                fetchLocal();
                state.pollTimer = setInterval(fetchLocal, 4000);
            }
        }

        document.getElementById('btn-pick-gallery').addEventListener('click', () => inputGallery.click());
        document.getElementById('btn-pick-camera').addEventListener('click', () => inputCamera.click());

        inputGallery.addEventListener('change', () => handleFiles(inputGallery.files));
        inputCamera.addEventListener('change', () => handleFiles(inputCamera.files));

        async function handleFiles(fileList) {
            const files = Array.from(fileList || []);
            inputGallery.value = '';
            inputCamera.value = '';
            for (const file of files) {
                await uploadSingleFile(file);
            }
        }

        function detectMediaType(file) {
            if (file.type.startsWith('video/')) return 'video';
            if (file.type.startsWith('image/')) return 'image';
            if (file.type.startsWith('audio/')) return 'audio';
            const ext = (file.name.split('.').pop() || '').toLowerCase();
            if (['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
            if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image';
            if (['mp3', 'wav', 'm4a', 'ogg', 'aac'].includes(ext)) return 'audio';
            return null;
        }

        function extractMetadataAndThumb(file, type) {
            return new Promise((resolve) => {
                const url = URL.createObjectURL(file);
                if (type === 'image') {
                    const img = new Image();
                    img.onload = () => {
                        const canvas = document.createElement('canvas');
                        const maxW = 320;
                        const scale = Math.min(1, maxW / img.width);
                        canvas.width = Math.max(1, Math.round(img.width * scale));
                        canvas.height = Math.max(1, Math.round(img.height * scale));
                        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                        const thumb = canvas.toDataURL('image/jpeg', 0.72);
                        URL.revokeObjectURL(url);
                        resolve({ duration: 4, thumbnail: thumb });
                    };
                    img.onerror = () => { URL.revokeObjectURL(url); resolve({ duration: 4, thumbnail: null }); };
                    img.src = url;
                } else if (type === 'video') {
                    const vid = document.createElement('video');
                    vid.preload = 'metadata';
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.onloadeddata = () => {
                        vid.currentTime = Math.min(0.5, (vid.duration || 1) / 2);
                    };
                    vid.onseeked = () => {
                        let thumb = null;
                        try {
                            const canvas = document.createElement('canvas');
                            const maxW = 320;
                            const scale = Math.min(1, maxW / (vid.videoWidth || 320));
                            canvas.width = Math.max(1, Math.round((vid.videoWidth || 320) * scale));
                            canvas.height = Math.max(1, Math.round((vid.videoHeight || 180) * scale));
                            canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
                            thumb = canvas.toDataURL('image/jpeg', 0.7);
                        } catch { /* ignore */ }
                        const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
                        URL.revokeObjectURL(url);
                        resolve({ duration: Math.round(dur * 10) / 10, thumbnail: thumb });
                    };
                    vid.onerror = () => { URL.revokeObjectURL(url); resolve({ duration: 5, thumbnail: null }); };
                    vid.src = url;
                } else if (type === 'audio') {
                    const aud = document.createElement('audio');
                    aud.preload = 'metadata';
                    aud.onloadedmetadata = () => {
                        const dur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 10;
                        URL.revokeObjectURL(url);
                        resolve({ duration: Math.round(dur * 10) / 10, thumbnail: null });
                    };
                    aud.onerror = () => { URL.revokeObjectURL(url); resolve({ duration: 10, thumbnail: null }); };
                    aud.src = url;
                } else {
                    URL.revokeObjectURL(url);
                    resolve({ duration: 4, thumbnail: null });
                }
            });
        }

        async function uploadSingleFile(file) {
            const type = detectMediaType(file);
            if (!type) {
                alert(`Formato non supportato: ${file.name}`);
                return;
            }

            const meta = await extractMetadataAndThumb(file, type);

            // Crea card di progresso
            const row = document.createElement('div');
            row.className = 'upload-item';

            const thumbEl = document.createElement('div');
            thumbEl.className = 'upload-thumb';
            if (meta.thumbnail) {
                const img = document.createElement('img');
                img.src = meta.thumbnail;
                img.alt = '';
                thumbEl.appendChild(img);
            } else {
                thumbEl.textContent = type === 'audio' ? '🎵' : (type === 'video' ? '🎬' : '🖼️');
            }

            const info = document.createElement('div');
            info.className = 'upload-info';
            const title = document.createElement('strong');
            title.textContent = file.name;
            const prog = document.createElement('progress');
            prog.max = 100;
            prog.value = 0;
            const status = document.createElement('span');
            status.className = 'upload-status';
            status.textContent = 'Caricamento 0%...';

            info.append(title, prog, status);
            row.append(thumbEl, info);
            uploadQueue.prepend(row);

            try {
                let fileUrl = '';
                let savedThumb = meta.thumbnail;

                if (state.session.storageMode === 'firebase_storage' && state.storage) {
                    const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
                    const ref = state.storage.ref(`media/${safeName}`);
                    const task = ref.put(file);

                    await new Promise((resolve, reject) => {
                        task.on('state_changed',
                            (snap) => {
                                const pct = Math.round((snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100);
                                prog.value = pct;
                                status.textContent = `Caricamento su Cloud ${pct}%...`;
                            },
                            reject,
                            resolve
                        );
                    });
                    fileUrl = await ref.getDownloadURL();
                } else {
                    const result = await uploadToLocalPhp(file, meta.thumbnail, (pct) => {
                        prog.value = pct;
                        status.textContent = `Caricamento ${pct}%...`;
                    });
                    fileUrl = result.url;
                    savedThumb = result.thumbnailUrl || meta.thumbnail;
                }

                const mediaId = 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                const mediaItem = {
                    id: mediaId,
                    type,
                    name: file.name,
                    url: fileUrl,
                    thumbnailUrl: savedThumb || null,
                    duration: meta.duration,
                    uploadedBy: state.session.user.id,
                    uploadedByName: state.session.user.name,
                    uploadedByColor: state.session.user.color,
                    createdAt: Date.now(),
                };

                if (state.db) {
                    await state.db.ref(`media/${mediaId}`).set(mediaItem);
                } else {
                    await fetch('api.php?action=local_state', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ op: 'add_media', item: mediaItem }),
                    });
                }

                prog.value = 100;
                status.textContent = '✅ Caricato! Pronto nell\'Editor';
                row.classList.add('is-done');
            } catch (err) {
                status.textContent = '❌ Errore: ' + (err.message || 'Caricamento fallito');
                row.classList.add('is-error');
            }
        }

        function uploadToLocalPhp(file, thumbnail, onProgress) {
            return new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', 'api.php?action=upload_local');
                xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) {
                        onProgress(Math.round((e.loaded / e.total) * 100));
                    }
                };
                xhr.onload = () => {
                    try {
                        const res = JSON.parse(xhr.responseText);
                        if (xhr.status >= 200 && xhr.status < 300 && res.ok) {
                            resolve(res);
                        } else {
                            reject(new Error(res.error || 'Errore upload'));
                        }
                    } catch {
                        reject(new Error('Risposta server non valida'));
                    }
                };
                xhr.onerror = () => reject(new Error('Connessione interrotta'));

                const fd = new FormData();
                fd.append('file', file);
                if (thumbnail) fd.append('thumbnail', thumbnail);
                xhr.send(fd);
            });
        }

        function renderRecentMedia(mediaMap) {
            const items = Object.values(mediaMap || {}).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            mediaCount.textContent = String(items.length);
            recentList.textContent = '';

            if (!items.length) {
                const p = document.createElement('p');
                p.className = 'muted';
                p.textContent = 'Nessun file caricato ancora. Scegli un video o una foto qui sopra!';
                recentList.appendChild(p);
                return;
            }

            items.slice(0, 12).forEach((item) => {
                const card = document.createElement('div');
                card.className = 'recent-card';

                const thumb = document.createElement('div');
                thumb.className = 'recent-thumb';
                if (item.thumbnailUrl) {
                    const img = document.createElement('img');
                    img.src = item.thumbnailUrl;
                    img.alt = item.name;
                    thumb.appendChild(img);
                } else {
                    thumb.textContent = item.type === 'audio' ? '🎵' : (item.type === 'video' ? '🎬' : '🖼️');
                }

                const badge = document.createElement('span');
                badge.className = `type-pill pill-${item.type}`;
                badge.textContent = item.type === 'video' ? 'Video' : (item.type === 'image' ? 'Foto' : 'Audio');
                thumb.appendChild(badge);

                const name = document.createElement('div');
                name.className = 'recent-name';
                name.textContent = item.name;

                card.append(thumb, name);
                recentList.appendChild(card);
            });
        }

        init();
    })();
    </script>
</body>
</html>
