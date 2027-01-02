/**
 * KidCut Studio — Motore Collaborativo Editor Video, Foto e Titoli
 *
 * Funzionalità:
 * - Login profili bambine (PIN verificato lato PHP)
 * - Sync Real-Time via Firebase Realtime Database (con fallback polling PHP locale)
 * - Upload file da PC (Drag & Drop + pulsante) verso Firebase Storage o PHP locale
 * - Timeline multi-traccia: Titoli (T1), Video/Foto (V1), Audio (A1)
 * - Operazioni clip: Drag & Drop spostamento, Trim sx/dx differenziato, Taglio (Split), Elimina
 * - Player HTML5 unificato (Video + Foto + Audio + Titoli in sovraimpressione)
 * - Presenza collaborativa in tempo reale e evidenziazione clip dell'altra bambina
 */

(function () {
    'use strict';

    // =========================================================================
    // Stato Applicazione
    // =========================================================================
    const state = {
        session: null,
        selectedProfileId: null,
        db: null,
        storage: null,
        pollTimer: null,
        heartbeatTimer: null,

        // Dati sincronizzati
        media: {},
        tracks: {
            titles: {},
            visual: {},
            audio: {},
        },
        presence: {},

        // UI & Editor
        mediaFilter: 'all',
        selectedClip: null, // { track, id }
        pxPerSec: 40,
        playhead: 0,
        isPlaying: false,
        rafId: null,
        lastFrameTs: 0,
        isInteracting: false, // true durante drag/trim locale

        // Player media attivi & audio
        activeVideoMediaId: null,
        activeVideoClipId: null,
        pendingVideoSeek: null,
        lastVideoSeekTs: 0,
        activeAudioMediaId: null,
        activeAudioClipId: null,
        pendingAudioSeek: null,
        lastAudioSeekTs: 0,
        volume: 1,
        isMuted: false,
    };

    const MIN_CLIP_DUR = 0.4;
    const TITLE_SIZE_MAP = {
        sm: 'clamp(1rem, 2.2vw, 1.5rem)',
        md: 'clamp(1.35rem, 3.2vw, 2.25rem)',
        lg: 'clamp(1.85rem, 4.4vw, 3.1rem)',
        xl: 'clamp(2.35rem, 5.8vw, 4.1rem)',
    };

    // =========================================================================
    // Riferimenti DOM
    // =========================================================================
    const dom = {
        loginScreen: document.getElementById('editor-login-screen'),
        editorShell: document.getElementById('editor-shell'),
        profileGrid: document.getElementById('editor-profile-grid'),
        loginForm: document.getElementById('editor-login-form'),
        pinInput: document.getElementById('editor-pin'),
        loginError: document.getElementById('editor-login-error'),

        projectHeading: document.getElementById('project-title-heading'),
        syncBadge: document.getElementById('sync-status-badge'),
        presenceBar: document.getElementById('presence-bar'),
        btnOpenQr: document.getElementById('btn-open-qr'),
        btnLogout: document.getElementById('btn-editor-logout'),
        qrDialog: document.getElementById('qr-dialog'),
        qrContainer: document.getElementById('editor-qrcode'),
        qrUrlText: document.getElementById('editor-qr-url'),

        // Libreria Media
        pcDropzone: document.getElementById('pc-dropzone'),
        pcFileInput: document.getElementById('pc-file-input'),
        btnPcUpload: document.getElementById('btn-pc-upload'),
        pcUploadQueue: document.getElementById('pc-upload-queue'),
        mediaList: document.getElementById('media-library-list'),
        btnNewTitleTop: document.getElementById('btn-new-title-top'),

        // Player
        previewStage: document.getElementById('preview-stage'),
        previewVideo: document.getElementById('preview-video'),
        previewImage: document.getElementById('preview-image'),
        previewAudio: document.getElementById('preview-audio'),
        previewEmpty: document.getElementById('preview-empty'),
        previewTitleOverlay: document.getElementById('preview-title-overlay'),
        previewTitleText: document.getElementById('preview-title-text'),
        btnRewind: document.getElementById('btn-rewind'),
        btnStepBack: document.getElementById('btn-step-back'),
        btnPlayPause: document.getElementById('btn-play-pause'),
        btnStepFwd: document.getElementById('btn-step-fwd'),
        btnMute: document.getElementById('btn-mute'),
        volumeSlider: document.getElementById('volume-slider'),
        timecodeCurrent: document.getElementById('timecode-current'),
        timecodeTotal: document.getElementById('timecode-total'),

        // Ispettore
        inspectorEmpty: document.getElementById('inspector-empty'),
        titleInspector: document.getElementById('title-inspector'),
        titleTextInput: document.getElementById('title-text-input'),
        titleColorSwatches: document.getElementById('title-color-swatches'),
        titleColorPicker: document.getElementById('title-color-picker'),
        titleFontSelect: document.getElementById('title-font-select'),
        titleMetaInfo: document.getElementById('title-meta-info'),

        clipInspector: document.getElementById('clip-inspector'),
        clipInfoBadge: document.getElementById('clip-info-badge'),
        clipInfoName: document.getElementById('clip-info-name'),
        clipInfoStart: document.getElementById('clip-info-start'),
        clipInfoDur: document.getElementById('clip-info-dur'),
        clipInfoTrimRow: document.getElementById('clip-info-trim-row'),
        clipInfoTrim: document.getElementById('clip-info-trim'),
        btnInspectorSplit: document.getElementById('btn-inspector-split'),
        btnInspectorDelete: document.getElementById('btn-inspector-delete'),

        // Timeline
        btnToolSplit: document.getElementById('btn-tool-split'),
        btnToolDelete: document.getElementById('btn-tool-delete'),
        btnToolAddTitle: document.getElementById('btn-tool-add-title'),
        btnZoomOut: document.getElementById('btn-zoom-out'),
        btnZoomIn: document.getElementById('btn-zoom-in'),
        zoomLabel: document.getElementById('zoom-label'),
        statusMsg: document.getElementById('timeline-status-msg'),

        timelineScroll: document.getElementById('timeline-scroll'),
        timelineCanvas: document.getElementById('timeline-canvas'),
        timelineRuler: document.getElementById('timeline-ruler'),
        timelinePlayhead: document.getElementById('timeline-playhead'),
        trackEls: {
            titles: document.getElementById('track-titles'),
            visual: document.getElementById('track-visual'),
            audio: document.getElementById('track-audio'),
        },
    };

    // =========================================================================
    // Inizializzazione & Autenticazione
    // =========================================================================
    async function init() {
        setupDialogLightDismissFallback();
        bindStaticEvents();

        try {
            const res = await fetch('api.php?action=session');
            const data = await res.json();
            if (data.authenticated) {
                startEditor(data);
            } else {
                renderLoginProfiles(data.profiles || []);
            }
        } catch {
            renderLoginProfiles([]);
        }
    }

    // Fallback Modern Web Guidance per <dialog closedby="any"> su Safari
    function setupDialogLightDismissFallback() {
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = (e, dialog) => {
                const r = dialog.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
                let pressedOutside = false;
                dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
                dialog.addEventListener('pointerup', (e) => {
                    if (pressedOutside && outside(e, dialog)) dialog.close();
                });
            });
        }
    }

    function renderLoginProfiles(profiles) {
        dom.profileGrid.textContent = '';
        profiles.forEach((p) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'profile-card';
            btn.style.setProperty('--kid-color', p.color);
            btn.setAttribute('role', 'radio');
            btn.setAttribute('aria-checked', 'false');

            const av = document.createElement('span');
            av.className = 'profile-avatar';
            av.textContent = p.avatar;

            const nm = document.createElement('span');
            nm.className = 'profile-name';
            nm.textContent = p.name;

            btn.append(av, nm);
            btn.addEventListener('click', () => {
                state.selectedProfileId = p.id;
                dom.profileGrid.querySelectorAll('.profile-card').forEach((el) => {
                    el.classList.remove('is-selected');
                    el.setAttribute('aria-checked', 'false');
                });
                btn.classList.add('is-selected');
                btn.setAttribute('aria-checked', 'true');
                dom.loginForm.hidden = false;
                dom.loginError.hidden = true;
                dom.pinInput.value = '';
                dom.pinInput.focus();
            });
            dom.profileGrid.appendChild(btn);
        });
    }

    dom.loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!state.selectedProfileId) return;
        dom.loginError.hidden = true;

        try {
            const res = await fetch('api.php?action=kid_login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    profileId: state.selectedProfileId,
                    pin: dom.pinInput.value.trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                dom.loginError.textContent = data.error || 'PIN errato! Riprova.';
                dom.loginError.hidden = false;
                dom.pinInput.select();
                return;
            }
            startEditor(data);
        } catch {
            dom.loginError.textContent = 'Errore di connessione al server.';
            dom.loginError.hidden = false;
        }
    });

    function startEditor(session) {
        state.session = session;
        dom.loginScreen.hidden = true;
        dom.editorShell.hidden = false;
        dom.projectHeading.textContent = session.projectTitle || 'Il Nostro Film';

        // Prepara QR code nel dialog
        dom.qrUrlText.textContent = session.uploadUrl || '';
        dom.qrContainer.textContent = '';
        if (typeof QRCode !== 'undefined' && session.uploadUrl) {
            new QRCode(dom.qrContainer, {
                text: session.uploadUrl,
                width: 190,
                height: 190,
                colorDark: '#1e1b4b',
                colorLight: '#ffffff',
            });
        }

        connectRealtimeSync(session);
        renderTimeline();
        updatePlayerAtPlayhead(true);
    }

    // =========================================================================
    // Sincronizzazione Real-Time (Firebase RTDB + Fallback PHP Locale)
    // =========================================================================
    function connectRealtimeSync(session) {
        if (session.syncMode === 'firebase' && session.firebaseConfig && typeof firebase !== 'undefined') {
            if (!firebase.apps.length) {
                firebase.initializeApp(session.firebaseConfig);
            }
            state.db = firebase.database();
            if (session.storageMode === 'firebase_storage') {
                state.storage = firebase.storage();
            }

            dom.syncBadge.textContent = '🟢 Firebase Real-Time Attivo';

            // Listener Libreria Media
            state.db.ref('media').on('value', (snap) => {
                state.media = snap.val() || {};
                renderMediaLibrary();
                renderTimeline();
            });

            // Listener Tracce Timeline (per traccia)
            ['titles', 'visual', 'audio'].forEach((trackName) => {
                state.db.ref(`timeline/tracks/${trackName}`).on('value', (snap) => {
                    state.tracks[trackName] = snap.val() || {};
                    if (!state.isInteracting) {
                        renderTimeline();
                        renderInspector();
                        updatePlayerAtPlayhead(false);
                    }
                });
            });

            // Listener Presenza Collaborativa
            state.db.ref('presence').on('value', (snap) => {
                state.presence = snap.val() || {};
                renderPresenceBar();
                if (!state.isInteracting) {
                    renderTimeline();
                }
            });

            // Registra presenza corrente + pulizia automatica alla disconnessione
            const myRef = state.db.ref(`presence/${session.user.id}`);
            const connectedRef = state.db.ref('.info/connected');
            connectedRef.on('value', (snap) => {
                if (snap.val() === true) {
                    myRef.onDisconnect().update({
                        online: false,
                        selectedClipId: null,
                        activity: '',
                        lastSeen: firebase.database.ServerValue.TIMESTAMP,
                    });
                    pushMyPresence();
                }
            });
        } else {
            // Fallback locale su PHP (funziona subito senza configurare Firebase)
            dom.syncBadge.textContent = '🟡 Modalità Locale PHP (configura Firebase in Admin per Cloud)';
            const pullLocal = async () => {
                if (state.isInteracting) return;
                try {
                    const res = await fetch('api.php?action=local_state');
                    if (!res.ok) return;
                    const data = await res.json();
                    state.media = data.media || {};
                    state.tracks.titles = (data.timeline && data.timeline.tracks && data.timeline.tracks.titles) || {};
                    state.tracks.visual = (data.timeline && data.timeline.tracks && data.timeline.tracks.visual) || {};
                    state.tracks.audio = (data.timeline && data.timeline.tracks && data.timeline.tracks.audio) || {};
                    state.presence = data.presence || {};

                    renderMediaLibrary();
                    renderPresenceBar();
                    renderTimeline();
                    renderInspector();
                    updatePlayerAtPlayhead(false);
                } catch { /* ignore */ }
            };
            pushMyPresence();
            pullLocal();
            state.pollTimer = setInterval(pullLocal, 1800);
            state.heartbeatTimer = setInterval(() => pushMyPresence(), 6000);
        }
    }

    async function pushMyPresence(activity = '') {
        if (!state.session) return;
        const u = state.session.user;
        const payload = {
            userId: u.id,
            name: u.name,
            avatar: u.avatar,
            color: u.color,
            online: true,
            selectedClipId: state.selectedClip ? state.selectedClip.id : null,
            selectedTrack: state.selectedClip ? state.selectedClip.track : null,
            activity,
            lastSeen: Date.now(),
        };

        if (state.db) {
            state.db.ref(`presence/${u.id}`).set(payload);
        } else {
            fetch('api.php?action=local_state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'presence', presence: payload }),
            }).catch(() => {});
        }
    }

    async function saveMediaItem(item) {
        state.media[item.id] = item;
        renderMediaLibrary();
        if (state.db) {
            await state.db.ref(`media/${item.id}`).set(item);
        } else {
            await fetch('api.php?action=local_state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'add_media', item }),
            });
        }
    }

    async function upsertClip(track, clip) {
        clip.updatedAt = Date.now();
        clip.updatedBy = state.session ? state.session.user.id : 'unknown';
        state.tracks[track][clip.id] = clip;

        if (state.db) {
            await state.db.ref(`timeline/tracks/${track}/${clip.id}`).set(clip);
        } else {
            await fetch('api.php?action=local_state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'upsert_clip', track, clip }),
            });
        }
    }

    async function deleteClipRemote(track, clipId) {
        delete state.tracks[track][clipId];
        if (state.db) {
            await state.db.ref(`timeline/tracks/${track}/${clipId}`).remove();
        } else {
            await fetch('api.php?action=local_state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'delete_clip', track, clipId }),
            });
        }
    }

    // =========================================================================
    // Presenza Collaborativa (Header & Evidenziazione Clip)
    // =========================================================================
    function getActivePeers() {
        const now = Date.now();
        const meId = state.session ? state.session.user.id : null;
        const peers = [];
        Object.values(state.presence || {}).forEach((p) => {
            if (!p || p.userId === meId) return;
            const fresh = state.db ? Boolean(p.online) : (Boolean(p.online) && (now - (p.lastSeen || 0)) < 20000);
            if (fresh) peers.push(p);
        });
        return peers;
    }

    function renderPresenceBar() {
        if (!state.session) return;
        dom.presenceBar.textContent = '';

        const allUsers = state.session.allUsers || [state.session.user];
        const now = Date.now();

        allUsers.forEach((u) => {
            const isMe = u.id === state.session.user.id;
            const p = state.presence[u.id];
            const isOnline = isMe || (p && p.online && (state.db || (now - (p.lastSeen || 0)) < 20000));

            const pill = document.createElement('div');
            pill.className = 'presence-pill' + (isOnline ? '' : ' is-offline');
            pill.style.setProperty('--kid-color', u.color);

            const dot = document.createElement('span');
            dot.className = 'presence-dot';

            const label = document.createElement('span');
            label.textContent = `${u.avatar} ${u.name}` + (isMe ? ' (Tu)' : (isOnline ? ' online' : ' offline'));

            pill.append(dot, label);

            if (!isMe && isOnline && p && p.activity) {
                const act = document.createElement('span');
                act.className = 'presence-activity';
                act.textContent = `• ${p.activity}`;
                pill.appendChild(act);
            }

            dom.presenceBar.appendChild(pill);
        });
    }

    // =========================================================================
    // Libreria Media & Upload dal PC
    // =========================================================================
    function renderMediaLibrary() {
        const items = Object.values(state.media || {})
            .filter((m) => state.mediaFilter === 'all' || m.type === state.mediaFilter)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        dom.mediaList.textContent = '';
        if (!items.length) {
            const p = document.createElement('p');
            p.className = 'empty-msg';
            p.textContent = state.mediaFilter === 'all'
                ? 'Nessun file ancora! Carica video o foto dal PC o dal cellulare.'
                : 'Nessun file di questo tipo.';
            dom.mediaList.appendChild(p);
            return;
        }

        items.forEach((item) => {
            const card = document.createElement('div');
            card.className = 'media-card';
            card.draggable = true;
            card.dataset.mediaId = item.id;

            card.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/kidcut-media-id', item.id);
                e.dataTransfer.effectAllowed = 'copy';
            });

            const thumb = document.createElement('div');
            thumb.className = 'media-card-thumb';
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

            const durTag = document.createElement('span');
            durTag.className = 'media-dur-tag';
            durTag.textContent = `${(item.duration || 4).toFixed(1)}s`;
            thumb.appendChild(durTag);

            const body = document.createElement('div');
            body.className = 'media-card-body';

            const title = document.createElement('div');
            title.className = 'media-card-title';
            title.textContent = item.name;
            title.title = item.name;

            const actions = document.createElement('div');
            actions.className = 'media-card-actions';

            const dot = document.createElement('span');
            dot.className = 'uploader-dot';
            dot.style.background = item.uploadedByColor || '#a855f7';
            dot.title = `Caricato da ${item.uploadedByName || 'Utente'}`;

            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'btn-add-clip';
            addBtn.textContent = '+ Timeline';
            addBtn.addEventListener('click', () => addMediaToTimeline(item));

            actions.append(dot, addBtn);
            body.append(title, actions);
            card.append(thumb, body);
            dom.mediaList.appendChild(card);
        });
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
                    const scale = Math.min(1, 320 / img.width);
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
                        const scale = Math.min(1, 320 / (vid.videoWidth || 320));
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

    async function handlePcFiles(fileList) {
        const files = Array.from(fileList || []);
        for (const file of files) {
            const type = detectMediaType(file);
            if (!type) {
                setStatus(`Formato non supportato: ${file.name}`);
                continue;
            }
            const meta = await extractMetadataAndThumb(file, type);

            const row = document.createElement('div');
            row.className = 'upload-item';
            const info = document.createElement('div');
            info.className = 'upload-info';
            const nameEl = document.createElement('strong');
            nameEl.textContent = file.name;
            const prog = document.createElement('progress');
            prog.max = 100;
            prog.value = 0;
            const status = document.createElement('span');
            status.className = 'upload-status';
            status.textContent = 'Caricamento 0%...';
            info.append(nameEl, prog, status);
            row.appendChild(info);
            dom.pcUploadQueue.prepend(row);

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
                                status.textContent = `Cloud ${pct}%...`;
                            },
                            reject,
                            resolve
                        );
                    });
                    fileUrl = await ref.getDownloadURL();
                } else {
                    const res = await uploadToLocalPhp(file, meta.thumbnail, (pct) => {
                        prog.value = pct;
                        status.textContent = `Caricamento ${pct}%...`;
                    });
                    fileUrl = res.url;
                    savedThumb = res.thumbnailUrl || meta.thumbnail;
                }

                const mediaId = 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                await saveMediaItem({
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
                });

                prog.value = 100;
                status.textContent = '✅ Pronto nella libreria!';
                setTimeout(() => row.remove(), 2500);
            } catch (err) {
                status.textContent = '❌ ' + (err.message || 'Errore caricamento');
            }
        }
    }

    function uploadToLocalPhp(file, thumbnail, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', 'api.php?action=upload_local');
            xhr.upload.onprogress = (e) => {
                if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
            };
            xhr.onload = () => {
                try {
                    const res = JSON.parse(xhr.responseText);
                    if (xhr.status >= 200 && xhr.status < 300 && res.ok) resolve(res);
                    else reject(new Error(res.error || 'Errore upload'));
                } catch {
                    reject(new Error('Risposta server non valida'));
                }
            };
            xhr.onerror = () => reject(new Error('Errore di rete'));
            const fd = new FormData();
            fd.append('file', file);
            if (thumbnail) fd.append('thumbnail', thumbnail);
            xhr.send(fd);
        });
    }

    // =========================================================================
    // Creazione Clip (Video, Foto, Audio, Titoli)
    // =========================================================================
    function getTrackEndTime(trackName) {
        let end = 0;
        Object.values(state.tracks[trackName] || {}).forEach((c) => {
            const e = (c.start || 0) + (c.duration || 0);
            if (e > end) end = e;
        });
        return Math.round(end * 100) / 100;
    }

    async function addMediaToTimeline(mediaItem, dropStartTime = null) {
        const track = mediaItem.type === 'audio' ? 'audio' : 'visual';
        const start = dropStartTime !== null ? Math.max(0, round2(dropStartTime)) : getTrackEndTime(track);
        const sourceDur = mediaItem.duration || (mediaItem.type === 'image' ? 4 : 5);
        const duration = mediaItem.type === 'image' ? 4 : sourceDur;

        const clip = {
            id: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            mediaId: mediaItem.id,
            type: mediaItem.type,
            name: mediaItem.name,
            start,
            duration: round2(duration),
            trimStart: 0,
            trimEnd: round2(sourceDur),
            sourceDuration: round2(sourceDur),
        };

        await upsertClip(track, clip);
        selectClip(track, clip.id);
        renderTimeline();
        updatePlayerAtPlayhead(true);
        setStatus(`Aggiunta clip "${clip.name}" sulla timeline!`);
    }

    async function addTitleClip() {
        const start = round2(state.playhead);
        const clip = {
            id: 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            type: 'title',
            start,
            duration: 3.0,
            text: 'Il Nostro Titolo ✨',
            color: '#ffffff',
            font: "'Fredoka', sans-serif",
            size: 'lg',
            position: 'center',
            bgStyle: 'pill',
        };

        await upsertClip('titles', clip);
        selectClip('titles', clip.id);
        renderTimeline();
        updatePlayerAtPlayhead(true);
        dom.titleTextInput.focus();
        dom.titleTextInput.select();
        setStatus('Nuovo titolo aggiunto! Modifica il testo nel pannello a destra.');
    }

    function selectClip(track, id) {
        if (!track || !id || !state.tracks[track] || !state.tracks[track][id]) {
            state.selectedClip = null;
            pushMyPresence('');
        } else {
            state.selectedClip = { track, id };
            const c = state.tracks[track][id];
            const act = c.type === 'title' ? 'sta modificando un titolo' : `sta modificando "${c.name || 'clip'}"`;
            pushMyPresence(act);
        }
        renderTimeline();
        renderInspector();
    }

    function getSelectedClipObj() {
        if (!state.selectedClip) return null;
        const { track, id } = state.selectedClip;
        return (state.tracks[track] && state.tracks[track][id]) || null;
    }

    // =========================================================================
    // Operazioni Clip: Taglio (Split) & Eliminazione
    // =========================================================================
    async function splitAtPlayhead() {
        let targetTrack = null;
        let clip = null;

        // Usa la clip selezionata se la testina è dentro di essa
        const sel = getSelectedClipObj();
        if (sel && state.playhead > sel.start + 0.15 && state.playhead < sel.start + sel.duration - 0.15) {
            targetTrack = state.selectedClip.track;
            clip = sel;
        } else {
            // Altrimenti cerca una clip sotto la testina (priorità: visual -> titles -> audio)
            for (const tr of ['visual', 'titles', 'audio']) {
                const found = Object.values(state.tracks[tr] || {}).find(
                    (c) => state.playhead > c.start + 0.15 && state.playhead < c.start + c.duration - 0.15
                );
                if (found) {
                    targetTrack = tr;
                    clip = found;
                    break;
                }
            }
        }

        if (!clip || !targetTrack) {
            setStatus('Sposta la testina rossa al centro di una clip prima di cliccare ✂️ Taglia.');
            return;
        }

        const cutOffset = round2(state.playhead - clip.start);
        const firstDur = cutOffset;
        const secondDur = round2(clip.duration - cutOffset);

        if (firstDur < MIN_CLIP_DUR || secondDur < MIN_CLIP_DUR) {
            setStatus('Le due parti dopo il taglio sarebbero troppo corte.');
            return;
        }

        const leftClip = { ...clip, duration: firstDur };
        const rightClip = {
            ...clip,
            id: (clip.type === 'title' ? 't_' : 'c_') + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            start: round2(clip.start + firstDur),
            duration: secondDur,
        };

        if (clip.type === 'video' || clip.type === 'audio') {
            const origTrimStart = clip.trimStart || 0;
            leftClip.trimEnd = round2(origTrimStart + firstDur);
            rightClip.trimStart = round2(origTrimStart + firstDur);
            rightClip.trimEnd = round2(rightClip.trimStart + secondDur);
        }

        await upsertClip(targetTrack, leftClip);
        await upsertClip(targetTrack, rightClip);
        selectClip(targetTrack, rightClip.id);
        renderTimeline();
        updatePlayerAtPlayhead(true);
        setStatus('✂️ Clip tagliata in due parti!');
    }

    async function deleteSelectedClip() {
        if (!state.selectedClip) {
            setStatus('Seleziona prima una clip sulla timeline per eliminarla.');
            return;
        }
        const { track, id } = state.selectedClip;
        state.selectedClip = null;
        await deleteClipRemote(track, id);
        pushMyPresence('');
        renderTimeline();
        renderInspector();
        updatePlayerAtPlayhead(true);
        setStatus('🗑️ Clip eliminata dalla timeline.');
    }

    // =========================================================================
    // Ispettore Titoli & Proprietà Clip
    // =========================================================================
    function renderInspector() {
        const clip = getSelectedClipObj();
        if (!clip) {
            dom.inspectorEmpty.hidden = false;
            dom.titleInspector.hidden = true;
            dom.clipInspector.hidden = true;
            return;
        }

        dom.inspectorEmpty.hidden = true;

        if (clip.type === 'title') {
            dom.titleInspector.hidden = false;
            dom.clipInspector.hidden = true;

            if (document.activeElement !== dom.titleTextInput) {
                dom.titleTextInput.value = clip.text || '';
            }
            dom.titleColorPicker.value = clip.color || '#ffffff';
            dom.titleColorSwatches.querySelectorAll('.swatch').forEach((sw) => {
                sw.classList.toggle('is-active', sw.dataset.color.toLowerCase() === (clip.color || '#ffffff').toLowerCase());
            });
            dom.titleFontSelect.value = clip.font || "'Fredoka', sans-serif";

            const setRadio = (name, val) => {
                const el = dom.titleInspector.querySelector(`input[name="${name}"][value="${val}"]`);
                if (el) el.checked = true;
            };
            setRadio('title_size', clip.size || 'lg');
            setRadio('title_pos', clip.position || 'center');
            setRadio('title_bg', clip.bgStyle || 'pill');

            dom.titleMetaInfo.textContent = `Inizio: ${clip.start.toFixed(1)}s • Durata: ${clip.duration.toFixed(1)}s`;
        } else {
            dom.titleInspector.hidden = true;
            dom.clipInspector.hidden = false;

            dom.clipInfoBadge.className = `type-pill pill-${clip.type}`;
            dom.clipInfoBadge.textContent = clip.type === 'video' ? 'Video' : (clip.type === 'image' ? 'Foto' : 'Audio');
            dom.clipInfoName.textContent = clip.name || 'Clip';
            dom.clipInfoStart.textContent = `${clip.start.toFixed(1)}s`;
            dom.clipInfoDur.textContent = `${clip.duration.toFixed(1)}s`;

            if (clip.type === 'video' || clip.type === 'audio') {
                dom.clipInfoTrimRow.hidden = false;
                dom.clipInfoTrim.textContent = `${(clip.trimStart || 0).toFixed(1)}s – ${(clip.trimEnd || clip.duration).toFixed(1)}s`;
            } else {
                dom.clipInfoTrimRow.hidden = true;
            }
        }
    }

    let titleSyncTimer = null;
    function updateSelectedTitleProp(patch) {
        const clip = getSelectedClipObj();
        if (!clip || clip.type !== 'title') return;
        const updated = { ...clip, ...patch };
        state.tracks.titles[clip.id] = updated;
        renderTimeline();
        updatePlayerAtPlayhead(false);

        clearTimeout(titleSyncTimer);
        titleSyncTimer = setTimeout(() => {
            upsertClip('titles', updated);
        }, 120);
    }

    // =========================================================================
    // Rendering Timeline, Righello, Clip, Drag & Trim
    // =========================================================================
    function getTotalDuration() {
        let maxEnd = 0;
        ['titles', 'visual', 'audio'].forEach((tr) => {
            Object.values(state.tracks[tr] || {}).forEach((c) => {
                const e = (c.start || 0) + (c.duration || 0);
                if (e > maxEnd) maxEnd = e;
            });
        });
        return round2(maxEnd);
    }

    function renderTimeline() {
        const totalDur = getTotalDuration();
        const displaySeconds = Math.max(30, Math.ceil(totalDur + 15));
        const canvasWidth = displaySeconds * state.pxPerSec;

        dom.timelineCanvas.style.width = `${canvasWidth}px`;
        dom.zoomLabel.textContent = `${state.pxPerSec} px/s`;
        dom.timecodeTotal.textContent = formatTimecode(totalDur);

        // Griglia di sfondo allineata ai secondi
        Object.values(dom.trackEls).forEach((lane) => {
            lane.style.backgroundSize = `${state.pxPerSec}px 100%`;
        });

        // Righello temporale
        dom.timelineRuler.textContent = '';
        const step = state.pxPerSec >= 60 ? 1 : (state.pxPerSec >= 30 ? 2 : 5);
        for (let s = 0; s <= displaySeconds; s += step) {
            const tick = document.createElement('div');
            tick.className = 'ruler-tick';
            tick.style.left = `${s * state.pxPerSec}px`;
            tick.textContent = `${s}s`;
            dom.timelineRuler.appendChild(tick);
        }

        // Mappa clip selezionate dall'altra bambina
        const peerClipMap = {};
        getActivePeers().forEach((p) => {
            if (p.selectedClipId) {
                peerClipMap[p.selectedClipId] = p;
            }
        });

        // Render clip per ogni traccia
        ['titles', 'visual', 'audio'].forEach((trackName) => {
            const lane = dom.trackEls[trackName];
            lane.textContent = '';

            const clips = Object.values(state.tracks[trackName] || {}).sort((a, b) => (a.start || 0) - (b.start || 0));
            clips.forEach((clip) => {
                const el = document.createElement('div');
                el.className = `tl-clip clip-${clip.type}`;
                el.style.left = `${(clip.start || 0) * state.pxPerSec}px`;
                el.style.width = `${Math.max(24, (clip.duration || 1) * state.pxPerSec)}px`;
                el.dataset.clipId = clip.id;
                el.dataset.track = trackName;

                if (state.selectedClip && state.selectedClip.id === clip.id && state.selectedClip.track === trackName) {
                    el.classList.add('is-selected');
                }

                const peer = peerClipMap[clip.id];
                if (peer) {
                    el.classList.add('is-peer-selected');
                    el.style.setProperty('--peer-color', peer.color || '#ff4d94');
                    const tag = document.createElement('span');
                    tag.className = 'peer-tag';
                    tag.textContent = `${peer.avatar} ${peer.name}`;
                    el.appendChild(tag);
                }

                // Maniglia Trim Sinistra
                const hLeft = document.createElement('div');
                hLeft.className = 'trim-handle trim-left';
                hLeft.title = 'Trascina per accorciare/allungare l\'inizio';
                hLeft.addEventListener('pointerdown', (e) => beginClipDrag(e, trackName, clip, 'trim-left'));

                // Miniatura opzionale
                const mediaItem = clip.mediaId ? state.media[clip.mediaId] : null;
                if (mediaItem && mediaItem.thumbnailUrl && clip.duration * state.pxPerSec > 70) {
                    const img = document.createElement('img');
                    img.className = 'clip-thumb-mini';
                    img.src = mediaItem.thumbnailUrl;
                    img.alt = '';
                    el.appendChild(img);
                }

                // Etichetta clip
                const lbl = document.createElement('span');
                lbl.className = 'clip-label';
                if (clip.type === 'title') {
                    lbl.textContent = `✨ ${clip.text || 'Titolo'}`;
                } else {
                    const ico = clip.type === 'video' ? '🎬' : (clip.type === 'image' ? '🖼️' : '🎵');
                    lbl.textContent = `${ico} ${clip.name || 'Clip'}`;
                }

                // Maniglia Trim Destra
                const hRight = document.createElement('div');
                hRight.className = 'trim-handle trim-right';
                hRight.title = 'Trascina per accorciare/allungare la fine';
                hRight.addEventListener('pointerdown', (e) => beginClipDrag(e, trackName, clip, 'trim-right'));

                el.append(hLeft, lbl, hRight);

                // Spostamento clip (Drag & Drop)
                el.addEventListener('pointerdown', (e) => {
                    if (e.target.classList.contains('trim-handle')) return;
                    beginClipDrag(e, trackName, clip, 'move');
                });

                lane.appendChild(el);
            });
        });

        updatePlayheadVisual();
    }

    function beginClipDrag(e, trackName, clip, mode) {
        e.preventDefault();
        e.stopPropagation();
        if (state.isPlaying) togglePlay(false);

        selectClip(trackName, clip.id);
        state.isInteracting = true;

        const startClientX = e.clientX;
        const orig = { ...clip };

        // Punti di snap (0, playhead, bordi delle altre clip)
        const snapPoints = [0, state.playhead];
        Object.values(state.tracks[trackName] || {}).forEach((other) => {
            if (other.id === clip.id) return;
            snapPoints.push(other.start, other.start + other.duration);
        });
        const snapThresholdSec = 10 / state.pxPerSec;

        const applySnap = (val) => {
            for (const sp of snapPoints) {
                if (Math.abs(val - sp) <= snapThresholdSec) return round2(sp);
            }
            return round2(val);
        };

        let latest = { ...orig };

        const onMove = (ev) => {
            const dxSec = (ev.clientX - startClientX) / state.pxPerSec;

            if (mode === 'move') {
                const rawStart = Math.max(0, orig.start + dxSec);
                latest.start = applySnap(rawStart);
            } else if (mode === 'trim-right') {
                let newDur = Math.max(MIN_CLIP_DUR, orig.duration + dxSec);
                if (orig.type === 'video' || orig.type === 'audio') {
                    const maxDur = (orig.sourceDuration || orig.duration) - (orig.trimStart || 0);
                    newDur = Math.min(newDur, Math.max(MIN_CLIP_DUR, maxDur));
                    latest.duration = round2(newDur);
                    latest.trimEnd = round2((orig.trimStart || 0) + latest.duration);
                } else {
                    // Foto e Titoli possono essere allungati liberamente!
                    latest.duration = round2(Math.min(120, newDur));
                }
            } else if (mode === 'trim-left') {
                const maxShift = orig.duration - MIN_CLIP_DUR;
                let shift = Math.min(maxShift, dxSec);
                if (orig.start + shift < 0) shift = -orig.start;

                if (orig.type === 'video' || orig.type === 'audio') {
                    const minShift = -(orig.trimStart || 0);
                    shift = Math.max(minShift, shift);
                    latest.start = round2(orig.start + shift);
                    latest.trimStart = round2((orig.trimStart || 0) + shift);
                    latest.duration = round2(orig.duration - shift);
                    latest.trimEnd = round2(latest.trimStart + latest.duration);
                } else {
                    latest.start = round2(orig.start + shift);
                    latest.duration = round2(orig.duration - shift);
                }
            }

            state.tracks[trackName][clip.id] = latest;
            renderTimeline();
            renderInspector();
            updatePlayerAtPlayhead(false);
        };

        const onUp = async () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            state.isInteracting = false;
            await upsertClip(trackName, latest);
            updatePlayerAtPlayhead(true);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }

    // =========================================================================
    // Motore di Riproduzione Sequenziale Unificato (Video + Foto + Audio + Titoli)
    // =========================================================================
    function setPlayhead(seconds, forceSeek = true) {
        state.playhead = Math.max(0, round2(seconds));
        updatePlayheadVisual();
        updatePlayerAtPlayhead(forceSeek);
    }

    function updatePlayheadVisual() {
        dom.timelinePlayhead.style.left = `${state.playhead * state.pxPerSec}px`;
        dom.timecodeCurrent.textContent = formatTimecode(state.playhead);
        dom.timelineRuler.setAttribute('aria-valuenow', String(state.playhead));
    }

    function findClipAtTime(trackName, t) {
        return Object.values(state.tracks[trackName] || {}).find(
            (c) => t >= (c.start || 0) && t < (c.start || 0) + (c.duration || 0)
        ) || null;
    }

    function applyVolumeState() {
        const effMuted = state.isMuted || state.volume <= 0;
        dom.previewVideo.muted = effMuted;
        dom.previewVideo.volume = state.volume;
        dom.previewAudio.muted = effMuted;
        dom.previewAudio.volume = state.volume;
        if (dom.btnMute) {
            dom.btnMute.textContent = effMuted ? '🔇' : '🔊';
            dom.btnMute.setAttribute('aria-pressed', String(effMuted));
        }
        if (dom.volumeSlider) {
            dom.volumeSlider.value = String(effMuted ? 0 : state.volume);
        }
    }

    function safePlayMedia(el) {
        applyVolumeState();
        const p = el.play();
        if (p && typeof p.catch === 'function') {
            p.catch((err) => {
                if (err && err.name === 'NotAllowedError') {
                    setStatus('🔊 Il browser ha bloccato l\'audio automatico: premi ▶️ Play per attivare l\'audio.');
                }
            });
        }
    }

    function syncMediaElement(el, clip, media, kind, forceSeek) {
        const isVideo = kind === 'video';
        const mediaIdKey = isVideo ? 'activeVideoMediaId' : 'activeAudioMediaId';
        const clipIdKey = isVideo ? 'activeVideoClipId' : 'activeAudioClipId';
        const pendingKey = isVideo ? 'pendingVideoSeek' : 'pendingAudioSeek';
        const lastSeekKey = isVideo ? 'lastVideoSeekTs' : 'lastAudioSeekTs';

        const targetTime = Math.max(0, (clip.trimStart || 0) + (state.playhead - clip.start));
        const mediaChanged = state[mediaIdKey] !== media.id;
        const clipChanged = state[clipIdKey] !== clip.id;

        if (mediaChanged) {
            state[mediaIdKey] = media.id;
            state[clipIdKey] = clip.id;
            state[pendingKey] = targetTime;
            state[lastSeekKey] = performance.now();
            el.src = media.url;
            el.load();
            if (state.isPlaying) {
                safePlayMedia(el);
            }
            return;
        }

        state[clipIdKey] = clip.id;

        if (el.readyState < 1) {
            state[pendingKey] = targetTime;
            if (state.isPlaying && el.paused) {
                safePlayMedia(el);
            }
            return;
        }

        const now = performance.now();
        const drift = Math.abs(el.currentTime - targetTime);
        const shouldSeek = forceSeek
            || clipChanged
            || (!state.isPlaying && drift > 0.08)
            || (state.isPlaying && !el.seeking && el.readyState >= 2 && drift > 0.75 && (now - state[lastSeekKey]) > 800);

        if (shouldSeek && !el.seeking) {
            try {
                el.currentTime = targetTime;
                state[lastSeekKey] = now;
            } catch { /* ignore */ }
        }

        if (state.isPlaying && el.paused) {
            safePlayMedia(el);
        } else if (!state.isPlaying && !el.paused) {
            el.pause();
        }
    }

    function updatePlayerAtPlayhead(forceSeek) {
        const t = state.playhead;
        const visualClip = findClipAtTime('visual', t);
        const titleClip = findClipAtTime('titles', t);
        const audioClip = findClipAtTime('audio', t);

        // 1. Traccia Visiva (Video o Foto)
        if (visualClip && visualClip.mediaId && state.media[visualClip.mediaId]) {
            const media = state.media[visualClip.mediaId];
            dom.previewEmpty.hidden = true;

            if (visualClip.type === 'image') {
                if (!dom.previewVideo.paused) dom.previewVideo.pause();
                state.activeVideoClipId = null;
                dom.previewVideo.hidden = true;
                dom.previewImage.hidden = false;
                if (dom.previewImage.dataset.src !== media.url) {
                    dom.previewImage.src = media.url;
                    dom.previewImage.dataset.src = media.url;
                }
            } else if (visualClip.type === 'video') {
                dom.previewImage.hidden = true;
                dom.previewVideo.hidden = false;
                syncMediaElement(dom.previewVideo, visualClip, media, 'video', forceSeek);
            }
        } else {
            if (!dom.previewVideo.paused) dom.previewVideo.pause();
            state.activeVideoClipId = null;
            dom.previewVideo.hidden = true;
            dom.previewImage.hidden = true;
            dom.previewEmpty.hidden = Boolean(titleClip);
        }

        // 2. Traccia Audio
        if (audioClip && audioClip.mediaId && state.media[audioClip.mediaId]) {
            const media = state.media[audioClip.mediaId];
            syncMediaElement(dom.previewAudio, audioClip, media, 'audio', forceSeek);
        } else {
            if (!dom.previewAudio.paused) dom.previewAudio.pause();
            state.activeAudioClipId = null;
        }

        // 3. Traccia Titoli (Overlay)
        if (titleClip) {
            dom.previewTitleOverlay.hidden = false;
            dom.previewTitleOverlay.className = `preview-title-overlay pos-${titleClip.position || 'center'} bg-${titleClip.bgStyle || 'pill'}`;
            dom.previewTitleText.textContent = titleClip.text || '';
            dom.previewTitleText.style.color = titleClip.color || '#ffffff';
            dom.previewTitleText.style.fontFamily = titleClip.font || "'Fredoka', sans-serif";
            dom.previewTitleText.style.fontSize = TITLE_SIZE_MAP[titleClip.size || 'lg'] || TITLE_SIZE_MAP.lg;
        } else {
            dom.previewTitleOverlay.hidden = true;
        }
    }

    function togglePlay(forceState = null) {
        const next = forceState !== null ? forceState : !state.isPlaying;
        const total = getTotalDuration();

        if (next && total <= 0) {
            setStatus('Aggiungi almeno un video, una foto o un titolo sulla timeline!');
            return;
        }
        if (next && state.playhead >= total - 0.05) {
            state.playhead = 0;
        }

        state.isPlaying = next;
        dom.btnPlayPause.textContent = state.isPlaying ? '⏸️' : '▶️';

        if (state.isPlaying) {
            applyVolumeState();
            state.lastFrameTs = performance.now();
            updatePlayerAtPlayhead(true);
            state.rafId = requestAnimationFrame(playbackTick);
        } else {
            if (state.rafId) cancelAnimationFrame(state.rafId);
            if (!dom.previewVideo.paused) dom.previewVideo.pause();
            if (!dom.previewAudio.paused) dom.previewAudio.pause();
        }
    }

    function playbackTick(now) {
        if (!state.isPlaying) return;
        const dt = (now - state.lastFrameTs) / 1000;
        state.lastFrameTs = now;

        const total = getTotalDuration();
        state.playhead = round2(state.playhead + Math.min(dt, 0.1));

        if (state.playhead >= total) {
            state.playhead = total;
            updatePlayheadVisual();
            updatePlayerAtPlayhead(false);
            togglePlay(false);
            return;
        }

        updatePlayheadVisual();
        updatePlayerAtPlayhead(false);
        state.rafId = requestAnimationFrame(playbackTick);
    }

    // =========================================================================
    // Event Binding UI
    // =========================================================================
    function bindStaticEvents() {
        // Logout
        dom.btnLogout.addEventListener('click', async () => {
            if (state.db && state.session) {
                await state.db.ref(`presence/${state.session.user.id}`).update({ online: false, selectedClipId: null });
            }
            await fetch('api.php?action=kid_logout', { method: 'POST' });
            location.reload();
        });

        // Dialog QR Code
        dom.btnOpenQr.addEventListener('click', () => {
            dom.qrDialog.showModal();
        });
        dom.qrDialog.addEventListener('close', () => {
            dom.qrDialog.returnValue = '';
        });

        // Upload PC (Pulsante + Drag & Drop)
        dom.btnPcUpload.addEventListener('click', () => dom.pcFileInput.click());
        dom.pcFileInput.addEventListener('change', () => {
            handlePcFiles(dom.pcFileInput.files);
            dom.pcFileInput.value = '';
        });

        ['dragenter', 'dragover'].forEach((evt) => {
            dom.pcDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                dom.pcDropzone.classList.add('is-dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            dom.pcDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                dom.pcDropzone.classList.remove('is-dragover');
            });
        });
        dom.pcDropzone.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                handlePcFiles(e.dataTransfer.files);
            }
        });

        // Filtri libreria
        document.querySelectorAll('.filter-chip').forEach((chip) => {
            chip.addEventListener('click', () => {
                state.mediaFilter = chip.dataset.filter;
                document.querySelectorAll('.filter-chip').forEach((c) => {
                    const active = c === chip;
                    c.classList.toggle('is-active', active);
                    c.setAttribute('aria-selected', String(active));
                });
                renderMediaLibrary();
            });
        });

        // Drop media dalla libreria direttamente sulle tracce
        Object.entries(dom.trackEls).forEach(([trackName, lane]) => {
            lane.addEventListener('dragover', (e) => {
                if (e.dataTransfer.types.includes('text/kidcut-media-id')) {
                    e.preventDefault();
                    lane.classList.add('is-drop-target');
                }
            });
            lane.addEventListener('dragleave', () => lane.classList.remove('is-drop-target'));
            lane.addEventListener('drop', (e) => {
                e.preventDefault();
                lane.classList.remove('is-drop-target');
                const mediaId = e.dataTransfer.getData('text/kidcut-media-id');
                if (mediaId && state.media[mediaId]) {
                    const rect = lane.getBoundingClientRect();
                    const x = Math.max(0, e.clientX - rect.left);
                    const dropTime = x / state.pxPerSec;
                    addMediaToTimeline(state.media[mediaId], dropTime);
                }
            });

            // Deseleziona cliccando area vuota della traccia
            lane.addEventListener('pointerdown', (e) => {
                if (e.target === lane) {
                    selectClip(null, null);
                }
            });
        });

        // Scrubbing Playhead sul righello e sulla testina
        const scrubAtClientX = (clientX) => {
            const rect = dom.timelineCanvas.getBoundingClientRect();
            const x = Math.max(0, clientX - rect.left);
            setPlayhead(x / state.pxPerSec, true);
        };

        const startScrub = (e) => {
            e.preventDefault();
            if (state.isPlaying) togglePlay(false);
            scrubAtClientX(e.clientX);
            const onMove = (ev) => scrubAtClientX(ev.clientX);
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };

        dom.timelineRuler.addEventListener('pointerdown', startScrub);
        dom.timelinePlayhead.querySelector('.playhead-head').addEventListener('pointerdown', startScrub);

        // Trasporto Player & Volume
        dom.btnPlayPause.addEventListener('click', () => togglePlay());
        dom.btnRewind.addEventListener('click', () => { togglePlay(false); setPlayhead(0, true); });
        dom.btnStepBack.addEventListener('click', () => { togglePlay(false); setPlayhead(state.playhead - 1, true); });
        dom.btnStepFwd.addEventListener('click', () => { togglePlay(false); setPlayhead(state.playhead + 1, true); });

        if (dom.btnMute) {
            dom.btnMute.addEventListener('click', () => {
                state.isMuted = !state.isMuted;
                if (!state.isMuted && state.volume === 0) state.volume = 1;
                applyVolumeState();
            });
        }
        if (dom.volumeSlider) {
            dom.volumeSlider.addEventListener('input', () => {
                state.volume = parseFloat(dom.volumeSlider.value);
                state.isMuted = state.volume <= 0;
                applyVolumeState();
            });
        }

        dom.previewVideo.addEventListener('loadedmetadata', () => {
            applyVolumeState();
            if (state.pendingVideoSeek !== null) {
                try {
                    dom.previewVideo.currentTime = state.pendingVideoSeek;
                    state.lastVideoSeekTs = performance.now();
                } catch { /* ignore */ }
                state.pendingVideoSeek = null;
            }
            if (state.isPlaying && dom.previewVideo.paused) {
                safePlayMedia(dom.previewVideo);
            }
        });

        dom.previewAudio.addEventListener('loadedmetadata', () => {
            applyVolumeState();
            if (state.pendingAudioSeek !== null) {
                try {
                    dom.previewAudio.currentTime = state.pendingAudioSeek;
                    state.lastAudioSeekTs = performance.now();
                } catch { /* ignore */ }
                state.pendingAudioSeek = null;
            }
            if (state.isPlaying && dom.previewAudio.paused) {
                safePlayMedia(dom.previewAudio);
            }
        });

        applyVolumeState();

        // Toolbar Timeline & Ispettore
        dom.btnNewTitleTop.addEventListener('click', addTitleClip);
        dom.btnToolAddTitle.addEventListener('click', addTitleClip);
        dom.btnToolSplit.addEventListener('click', splitAtPlayhead);
        dom.btnInspectorSplit.addEventListener('click', splitAtPlayhead);
        dom.btnToolDelete.addEventListener('click', deleteSelectedClip);
        dom.btnInspectorDelete.addEventListener('click', deleteSelectedClip);

        dom.btnZoomIn.addEventListener('click', () => {
            state.pxPerSec = Math.min(100, state.pxPerSec + 10);
            renderTimeline();
        });
        dom.btnZoomOut.addEventListener('click', () => {
            state.pxPerSec = Math.max(20, state.pxPerSec - 10);
            renderTimeline();
        });

        // Controlli Editor Titoli (real-time)
        dom.titleTextInput.addEventListener('input', () => {
            updateSelectedTitleProp({ text: dom.titleTextInput.value });
        });
        dom.titleColorSwatches.querySelectorAll('.swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                dom.titleColorPicker.value = sw.dataset.color;
                updateSelectedTitleProp({ color: sw.dataset.color });
                renderInspector();
            });
        });
        dom.titleColorPicker.addEventListener('input', () => {
            updateSelectedTitleProp({ color: dom.titleColorPicker.value });
            renderInspector();
        });
        dom.titleFontSelect.addEventListener('change', () => {
            updateSelectedTitleProp({ font: dom.titleFontSelect.value });
        });
        dom.titleInspector.querySelectorAll('input[name="title_size"]').forEach((r) => {
            r.addEventListener('change', () => updateSelectedTitleProp({ size: r.value }));
        });
        dom.titleInspector.querySelectorAll('input[name="title_pos"]').forEach((r) => {
            r.addEventListener('change', () => updateSelectedTitleProp({ position: r.value }));
        });
        dom.titleInspector.querySelectorAll('input[name="title_bg"]').forEach((r) => {
            r.addEventListener('change', () => updateSelectedTitleProp({ bgStyle: r.value }));
        });

        // Scorciatoie da tastiera (Space = Play/Pausa, S = Taglia, Canc/Backspace = Elimina)
        window.addEventListener('keydown', (e) => {
            if (dom.editorShell.hidden) return;
            const tag = (e.target && e.target.tagName) || '';
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

            if (e.code === 'Space') {
                e.preventDefault();
                togglePlay();
            } else if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                splitAtPlayhead();
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                if (state.selectedClip) {
                    e.preventDefault();
                    deleteSelectedClip();
                }
            }
        });
    }

    // =========================================================================
    // Utility
    // =========================================================================
    function round2(n) {
        return Math.round(n * 100) / 100;
    }

    function formatTimecode(sec) {
        const s = Math.max(0, sec || 0);
        const mins = Math.floor(s / 60);
        const rem = (s % 60).toFixed(1).padStart(4, '0');
        return `${String(mins).padStart(2, '0')}:${rem}`;
    }

    function setStatus(msg) {
        dom.statusMsg.textContent = msg;
    }

    init();
})();
