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

        // Player media attivi & audio (pool dinamico per A1..A6)
        activeVideoMediaId: null,
        activeVideoClipId: null,
        pendingVideoSeek: null,
        lastVideoSeekTs: 0,
        audioPlayers: {}, // laneIdx -> { el, mediaId, clipId, pendingSeek, lastSeekTs }
        volume: 1,
        isMuted: false,

        // Tracce dinamiche, Mixer Audio (Volume / Mute / Solo) & Magnete
        visualLanes: Math.max(1, Math.min(5, parseInt(localStorage.getItem('kidcut_vlanes') || '1', 10) || 1)),
        audioLanes: Math.max(2, Math.min(6, parseInt(localStorage.getItem('kidcut_alanes') || '2', 10) || 2)),
        audioTrackMixer: (() => {
            try {
                const parsed = JSON.parse(localStorage.getItem('kidcut_audio_mixer') || '{}');
                return (parsed && typeof parsed === 'object') ? parsed : {};
            } catch { return {}; }
        })(),
        snapEnabled: localStorage.getItem('kidcut_snap') !== 'false',

        // Doppiaggio dal vivo & Export Video
        isDubbing: false,
        dubStartPlayhead: 0,
        dubLiveClipEl: null,
        isExporting: false,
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
        btnOpenExport: document.getElementById('btn-open-export'),
        btnOpenQr: document.getElementById('btn-open-qr'),
        btnLogout: document.getElementById('btn-editor-logout'),
        qrDialog: document.getElementById('qr-dialog'),
        qrContainer: document.getElementById('editor-qrcode'),
        qrUrlText: document.getElementById('editor-qr-url'),

        // Barra Doppiaggio dal Vivo
        dubbingBar: document.getElementById('dubbing-bar'),
        dubTimer: document.getElementById('dub-timer'),
        dubMeterFill: document.getElementById('dub-meter-fill'),
        dubMuteBg: document.getElementById('dub-mute-bg'),
        btnDubStop: document.getElementById('btn-dub-stop'),
        btnDubCancel: document.getElementById('btn-dub-cancel'),

        // Dialog Esportazione Video
        exportDialog: document.getElementById('export-dialog'),
        btnExportClose: document.getElementById('btn-export-close'),
        btnExportCancel: document.getElementById('btn-export-cancel'),
        btnExportStart: document.getElementById('btn-export-start'),
        exportSettings: document.getElementById('export-settings'),
        exportFilename: document.getElementById('export-filename'),
        exportResolution: document.getElementById('export-resolution'),
        exportProgressWrap: document.getElementById('export-progress-wrap'),
        exportCanvas: document.getElementById('export-canvas'),
        exportProgress: document.getElementById('export-progress'),
        exportStatus: document.getElementById('export-status'),
        exportDoneWrap: document.getElementById('export-done-wrap'),
        exportDownloadLink: document.getElementById('export-download-link'),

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
        previewAudio2: document.getElementById('preview-audio-2'),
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
        btnInspectorExtractAudio: document.getElementById('btn-inspector-extract-audio'),
        btnInspectorSplit: document.getElementById('btn-inspector-split'),
        btnInspectorDelete: document.getElementById('btn-inspector-delete'),

        // Timeline
        btnToolSplit: document.getElementById('btn-tool-split'),
        btnToolDelete: document.getElementById('btn-tool-delete'),
        btnToolAddTitle: document.getElementById('btn-tool-add-title'),
        btnToolRecord: document.getElementById('btn-tool-record'),
        btnAddVideoTrack: document.getElementById('btn-add-video-track'),
        btnAddAudioTrack: document.getElementById('btn-add-audio-track'),
        btnToolSnap: document.getElementById('btn-tool-snap'),
        btnZoomOut: document.getElementById('btn-zoom-out'),
        btnZoomIn: document.getElementById('btn-zoom-in'),
        zoomLabel: document.getElementById('zoom-label'),
        statusMsg: document.getElementById('timeline-status-msg'),

        trackHeaders: document.getElementById('track-headers'),
        tracksContainer: document.getElementById('timeline-tracks-container'),
        snapLine: document.getElementById('timeline-snap-line'),
        timelineScroll: document.getElementById('timeline-scroll'),
        timelineCanvas: document.getElementById('timeline-canvas'),
        timelineRuler: document.getElementById('timeline-ruler'),
        timelinePlayhead: document.getElementById('timeline-playhead'),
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

    function uploadToLocalPhp(file, thumbnail, onProgress, mediaType = '') {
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
            if (mediaType) fd.append('mediaType', mediaType);
            xhr.send(fd);
        });
    }

    // =========================================================================
    // Creazione Clip (Video + Audio separato su A1, Foto, Audio su A2, Titoli)
    // =========================================================================
    function getTrackEndTime(trackName, laneIdx = null) {
        let end = 0;
        Object.values(state.tracks[trackName] || {}).forEach((c) => {
            if (laneIdx !== null && (c.lane || 0) !== laneIdx) return;
            const e = (c.start || 0) + (c.duration || 0);
            if (e > end) end = e;
        });
        return Math.round(end * 100) / 100;
    }

    async function addMediaToTimeline(mediaItem, dropStartTime = null, targetLane = null) {
        const track = mediaItem.type === 'audio' ? 'audio' : 'visual';
        const lane = track === 'audio'
            ? (targetLane !== null ? targetLane : 1)
            : (targetLane !== null ? targetLane : 0);
        const start = dropStartTime !== null
            ? Math.max(0, round2(dropStartTime))
            : getTrackEndTime(track, lane);
        const sourceDur = mediaItem.duration || (mediaItem.type === 'image' ? 4 : 5);
        const duration = mediaItem.type === 'image' ? 4 : sourceDur;

        const clip = {
            id: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            mediaId: mediaItem.id,
            type: mediaItem.type,
            lane,
            name: mediaItem.name,
            start,
            duration: round2(duration),
            trimStart: 0,
            trimEnd: round2(sourceDur),
            sourceDuration: round2(sourceDur),
        };

        if (mediaItem.type === 'video') {
            // Separa automaticamente l'audio del video sulla Traccia A1!
            clip.muteVideoAudio = true;
            await upsertClip('visual', clip);

            const audioClip = {
                id: 'a_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                mediaId: mediaItem.id,
                type: 'audio',
                lane: 0,
                isVideoAudio: true,
                linkedVideoClipId: clip.id,
                name: mediaItem.name,
                start,
                duration: round2(duration),
                trimStart: 0,
                trimEnd: round2(sourceDur),
                sourceDuration: round2(sourceDur),
            };
            await upsertClip('audio', audioClip);
            selectClip('visual', clip.id);
            renderTimeline();
            updatePlayerAtPlayhead(true);
            setStatus(`🎬 Video aggiunto su V${lane + 1} e audio separato su Traccia A1!`);
            return;
        }

        await upsertClip(track, clip);
        selectClip(track, clip.id);
        renderTimeline();
        updatePlayerAtPlayhead(true);
        setStatus(`Aggiunta clip "${clip.name}" sulla timeline!`);
    }

    async function extractAudioFromSelectedVideo() {
        const clip = getSelectedClipObj();
        if (!clip || clip.type !== 'video' || !state.selectedClip) return;

        const updatedVideo = { ...clip, muteVideoAudio: true };
        await upsertClip('visual', updatedVideo);

        const audioClip = {
            id: 'a_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            mediaId: clip.mediaId,
            type: 'audio',
            lane: 0,
            isVideoAudio: true,
            linkedVideoClipId: clip.id,
            name: clip.name,
            start: clip.start,
            duration: clip.duration,
            trimStart: clip.trimStart || 0,
            trimEnd: clip.trimEnd || clip.duration,
            sourceDuration: clip.sourceDuration || clip.duration,
        };
        await upsertClip('audio', audioClip);
        renderTimeline();
        renderInspector();
        updatePlayerAtPlayhead(true);
        setStatus('🔊 Audio estratto sulla Traccia A1! Ora puoi spostarlo, tagliarlo o eliminarlo.');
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

            if (dom.btnInspectorExtractAudio) {
                dom.btnInspectorExtractAudio.hidden = !(clip.type === 'video' && !clip.muteVideoAudio);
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

    function ensureLaneCapacityFromClips() {
        let maxV = state.visualLanes;
        let maxA = state.audioLanes;
        Object.values(state.tracks.visual || {}).forEach((c) => {
            const needed = (c.lane || 0) + 1;
            if (needed > maxV) maxV = Math.min(5, needed);
        });
        Object.values(state.tracks.audio || {}).forEach((c) => {
            const needed = (c.lane || 0) + 1;
            if (needed > maxA) maxA = Math.min(6, needed);
        });
        state.visualLanes = maxV;
        state.audioLanes = maxA;
    }

    function getTrackLaneElement(trackName, laneIdx = 0) {
        if (!dom.tracksContainer) return null;
        if (trackName === 'titles') {
            return dom.tracksContainer.querySelector('.track-lane[data-track="titles"]');
        }
        return dom.tracksContainer.querySelector(`.track-lane[data-track="${trackName}"][data-lane="${laneIdx}"]`);
    }

    function attachLaneDropEvents(laneEl, trackName, laneIdx) {
        laneEl.addEventListener('dragover', (e) => {
            if (e.dataTransfer.types.includes('text/kidcut-media-id')) {
                e.preventDefault();
                laneEl.classList.add('is-drop-target');
            }
        });
        laneEl.addEventListener('dragleave', () => laneEl.classList.remove('is-drop-target'));
        laneEl.addEventListener('drop', (e) => {
            e.preventDefault();
            laneEl.classList.remove('is-drop-target');
            const mediaId = e.dataTransfer.getData('text/kidcut-media-id');
            if (mediaId && state.media[mediaId]) {
                const rect = laneEl.getBoundingClientRect();
                const x = Math.max(0, e.clientX - rect.left);
                const dropTime = x / state.pxPerSec;
                const media = state.media[mediaId];
                const mediaTrack = media.type === 'audio' ? 'audio' : 'visual';
                const targetLane = mediaTrack === trackName ? laneIdx : null;
                addMediaToTimeline(media, dropTime, targetLane);
            }
        });
        laneEl.addEventListener('pointerdown', (e) => {
            if (e.target === laneEl) {
                selectClip(null, null);
            }
        });
    }

    function getTrackMixer(laneIdx) {
        const key = String(laneIdx);
        if (!state.audioTrackMixer[key]) {
            state.audioTrackMixer[key] = { volume: 1, muted: false, solo: false };
        }
        const m = state.audioTrackMixer[key];
        return {
            volume: typeof m.volume === 'number' ? Math.max(0, Math.min(1, m.volume)) : 1,
            muted: Boolean(m.muted),
            solo: Boolean(m.solo),
        };
    }

    function saveAudioTrackMixer() {
        try {
            localStorage.setItem('kidcut_audio_mixer', JSON.stringify(state.audioTrackMixer));
        } catch { /* ignore */ }
    }

    function getEffectiveLaneAudio(laneIdx) {
        let anySolo = false;
        for (let i = 0; i < state.audioLanes; i++) {
            if (getTrackMixer(i).solo) {
                anySolo = true;
                break;
            }
        }
        const m = getTrackMixer(laneIdx);
        const muted = m.muted || (anySolo && !m.solo) || m.volume <= 0;
        return { muted, volume: muted ? 0 : m.volume };
    }

    function syncAudioLaneMutedVisuals() {
        for (let a = 0; a < state.audioLanes; a++) {
            const laneEl = getTrackLaneElement('audio', a);
            if (!laneEl) continue;
            const eff = getEffectiveLaneAudio(a);
            laneEl.classList.toggle('is-lane-muted', eff.muted);
        }
    }

    function buildTrackRows() {
        ensureLaneCapacityFromClips();
        dom.trackHeaders.textContent = '';
        dom.tracksContainer.textContent = '';

        // Angolo righello
        const corner = document.createElement('div');
        corner.className = 'ruler-corner';
        corner.textContent = 'Tempo';
        dom.trackHeaders.appendChild(corner);

        const addRow = (headerClass, rowClass, titleText, subText, trackName, laneIdx, laneClass, ariaLabel) => {
            const h = document.createElement('div');
            h.className = `track-header ${headerClass} ${rowClass}`;

            if (trackName === 'audio') {
                const mixer = getTrackMixer(laneIdx);
                const topRow = document.createElement('div');
                topRow.className = 'track-header-top';

                const sp = document.createElement('span');
                sp.textContent = titleText;

                const btns = document.createElement('div');
                btns.className = 'track-mixer-btns';

                const btnM = document.createElement('button');
                btnM.type = 'button';
                btnM.className = 'btn-mixer btn-mute-tr' + (mixer.muted ? ' is-active' : '');
                btnM.textContent = 'M';
                btnM.title = `Silenzia (Mute) ${titleText}`;
                btnM.setAttribute('aria-label', `Silenzia ${titleText}`);
                btnM.setAttribute('aria-pressed', String(mixer.muted));
                btnM.addEventListener('click', () => {
                    const cur = getTrackMixer(laneIdx);
                    state.audioTrackMixer[String(laneIdx)] = { ...cur, muted: !cur.muted };
                    saveAudioTrackMixer();
                    renderTimeline();
                    applyVolumeState();
                });

                const btnS = document.createElement('button');
                btnS.type = 'button';
                btnS.className = 'btn-mixer btn-solo-tr' + (mixer.solo ? ' is-active' : '');
                btnS.textContent = 'S';
                btnS.title = `Ascolta solo (Solo) ${titleText}`;
                btnS.setAttribute('aria-label', `Solo ${titleText}`);
                btnS.setAttribute('aria-pressed', String(mixer.solo));
                btnS.addEventListener('click', () => {
                    const cur = getTrackMixer(laneIdx);
                    state.audioTrackMixer[String(laneIdx)] = { ...cur, solo: !cur.solo };
                    saveAudioTrackMixer();
                    renderTimeline();
                    applyVolumeState();
                });

                btns.append(btnM, btnS);
                topRow.append(sp, btns);

                const volRow = document.createElement('div');
                volRow.className = 'track-vol-row';

                const slider = document.createElement('input');
                slider.type = 'range';
                slider.className = 'track-vol-slider';
                slider.min = '0';
                slider.max = '1';
                slider.step = '0.05';
                slider.value = String(mixer.volume);
                slider.setAttribute('aria-label', `Volume ${titleText}`);

                const pct = document.createElement('span');
                pct.className = 'track-vol-pct';
                pct.textContent = `${Math.round(mixer.volume * 100)}%`;

                slider.addEventListener('input', () => {
                    const val = parseFloat(slider.value);
                    const cur = getTrackMixer(laneIdx);
                    state.audioTrackMixer[String(laneIdx)] = { ...cur, volume: val };
                    pct.textContent = `${Math.round(val * 100)}%`;
                    saveAudioTrackMixer();
                    syncAudioLaneMutedVisuals();
                    applyVolumeState();
                });

                volRow.append(slider, pct);
                h.append(topRow, volRow);
            } else {
                const sp = document.createElement('span');
                sp.textContent = titleText;
                const sm = document.createElement('small');
                sm.textContent = subText;
                h.append(sp, sm);
            }

            dom.trackHeaders.appendChild(h);

            const lane = document.createElement('div');
            lane.className = `track-lane ${laneClass}`;
            if (trackName === 'audio' && getEffectiveLaneAudio(laneIdx).muted) {
                lane.classList.add('is-lane-muted');
            }
            lane.dataset.track = trackName;
            lane.dataset.lane = String(laneIdx);
            lane.style.backgroundSize = `${state.pxPerSec}px 100%`;
            lane.setAttribute('aria-label', ariaLabel);
            attachLaneDropEvents(lane, trackName, laneIdx);
            dom.tracksContainer.appendChild(lane);
            return lane;
        };

        // 1. Traccia Titoli (T1)
        addRow('th-titles', 'row-title', '✨ Titoli', 'Overlay T1', 'titles', 0, 'lane-titles', 'Traccia Titoli');

        // 2. Tracce Video & Foto (dalla più alta Vn fino a V1, così V2 sta sopra V1!)
        for (let v = state.visualLanes - 1; v >= 0; v--) {
            const num = v + 1;
            const sub = v === 0 ? 'Principale' : `Overlay V${num}`;
            addRow('th-visual', 'row-visual', `🎬 Video V${num}`, sub, 'visual', v, 'lane-visual', `Traccia Video V${num}`);
        }

        // 3. Tracce Audio (da A1 fino a An) con mixer M / S / Volume
        for (let a = 0; a < state.audioLanes; a++) {
            const num = a + 1;
            const isA1 = a === 0;
            const isA2 = a === 1;
            const title = isA1 ? '🔊 Audio A1' : (isA2 ? '🎙️ Voce A2' : `🎵 Audio A${num}`);
            const sub = isA1 ? 'Audio Video' : (isA2 ? 'Voce / Musica' : `Traccia A${num}`);
            const hCls = a % 2 === 1 ? 'th-audio-2' : 'th-audio';
            addRow(hCls, 'row-audio', title, sub, 'audio', a, 'lane-audio', `Traccia Audio A${num}`);
        }
    }

    function renderTimeline() {
        const totalDur = getTotalDuration();
        const displaySeconds = Math.max(30, Math.ceil(totalDur + 15));
        const canvasWidth = displaySeconds * state.pxPerSec;

        dom.timelineCanvas.style.width = `${canvasWidth}px`;
        dom.zoomLabel.textContent = `${state.pxPerSec} px/s`;
        dom.timecodeTotal.textContent = formatTimecode(totalDur);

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

        // Ricostruisci intestazioni e corsie tracce dinamiche
        buildTrackRows();

        // Riattacca eventuale clip rossa di doppiaggio dal vivo se attiva
        if (state.isDubbing && state.dubLiveClipEl) {
            const a2Lane = getTrackLaneElement('audio', 1);
            if (a2Lane) a2Lane.appendChild(state.dubLiveClipEl);
        }

        // Mappa clip selezionate dall'altra bambina
        const peerClipMap = {};
        getActivePeers().forEach((p) => {
            if (p.selectedClipId) {
                peerClipMap[p.selectedClipId] = p;
            }
        });

        // Render clip su ogni corsia
        ['titles', 'visual', 'audio'].forEach((trackName) => {
            const clips = Object.values(state.tracks[trackName] || {}).sort((a, b) => (a.start || 0) - (b.start || 0));
            clips.forEach((clip) => {
                const laneIdx = trackName === 'titles' ? 0 : (clip.lane || 0);
                const lane = getTrackLaneElement(trackName, laneIdx);
                if (!lane) return;

                const isAltAudio = trackName === 'audio' && laneIdx >= 1;
                const el = document.createElement('div');
                el.className = `tl-clip clip-${clip.type}` + (isAltAudio ? ' clip-audio-voice' : '');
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

                // Miniatura opzionale (solo su tracce video/foto)
                const mediaItem = clip.mediaId ? state.media[clip.mediaId] : null;
                if (trackName === 'visual' && mediaItem && mediaItem.thumbnailUrl && clip.duration * state.pxPerSec > 70) {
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
                } else if (trackName === 'audio') {
                    const ico = clip.isVideoAudio ? '🔊' : (laneIdx === 1 ? '🎙️' : '🎵');
                    lbl.textContent = `${ico} ${clip.name || 'Audio'}`;
                } else {
                    const ico = clip.type === 'video' ? '🎬' : '🖼️';
                    lbl.textContent = `${ico} ${clip.name || 'Clip'}`;
                }

                // Maniglia Trim Destra
                const hRight = document.createElement('div');
                hRight.className = 'trim-handle trim-right';
                hRight.title = 'Trascina per accorciare/allungare la fine';
                hRight.addEventListener('pointerdown', (e) => beginClipDrag(e, trackName, clip, 'trim-right'));

                el.append(hLeft, lbl, hRight);

                // Spostamento clip (Drag & Drop orizzontale e tra tracce!)
                el.addEventListener('pointerdown', (e) => {
                    if (e.target.classList.contains('trim-handle')) return;
                    beginClipDrag(e, trackName, clip, 'move');
                });

                lane.appendChild(el);
            });
        });

        updatePlayheadVisual();
    }

    function hideSnapLine() {
        if (dom.snapLine) dom.snapLine.hidden = true;
    }

    function showSnapLineAt(seconds) {
        if (!dom.snapLine) return;
        dom.snapLine.style.left = `${seconds * state.pxPerSec}px`;
        dom.snapLine.hidden = false;
    }

    function beginClipDrag(e, trackName, clip, mode) {
        e.preventDefault();
        e.stopPropagation();
        if (state.isPlaying) togglePlay(false);

        selectClip(trackName, clip.id);
        state.isInteracting = true;

        const startClientX = e.clientX;
        const orig = { ...clip };

        // Raccogli punti magnetici da TUTTE le tracce (0, playhead, inizio/fine di tutte le altre clip)
        const snapPoints = [0, state.playhead];
        ['titles', 'visual', 'audio'].forEach((tr) => {
            Object.values(state.tracks[tr] || {}).forEach((other) => {
                if (other.id === clip.id) return;
                snapPoints.push(other.start || 0, round2((other.start || 0) + (other.duration || 0)));
            });
        });
        const snapThresholdSec = 12 / state.pxPerSec;

        const findSnap = (val) => {
            if (!state.snapEnabled) return null;
            let best = null;
            let bestDist = snapThresholdSec;
            for (const sp of snapPoints) {
                const d = Math.abs(val - sp);
                if (d <= bestDist) {
                    bestDist = d;
                    best = round2(sp);
                }
            }
            return best;
        };

        let latest = { ...orig };

        const onMove = (ev) => {
            const dxSec = (ev.clientX - startClientX) / state.pxPerSec;
            let snappedAt = null;

            if (mode === 'move') {
                const rawStart = Math.max(0, orig.start + dxSec);
                const rawEnd = rawStart + orig.duration;

                // Controlla magnete sia sul bordo sinistro che sul bordo destro della clip!
                const snapLeft = findSnap(rawStart);
                const snapRight = findSnap(rawEnd);

                if (snapLeft !== null && (snapRight === null || Math.abs(rawStart - snapLeft) <= Math.abs(rawEnd - snapRight))) {
                    latest.start = Math.max(0, snapLeft);
                    snappedAt = latest.start;
                } else if (snapRight !== null) {
                    latest.start = Math.max(0, round2(snapRight - orig.duration));
                    snappedAt = snapRight;
                } else {
                    latest.start = round2(rawStart);
                }

                // Spostamento verticale tra una traccia e l'altra (V1<->V2.. e A1<->A2<->A3..)
                if (trackName === 'visual' || trackName === 'audio') {
                    const candidateLanes = dom.tracksContainer.querySelectorAll(`.track-lane[data-track="${trackName}"]`);
                    candidateLanes.forEach((laneEl) => {
                        const r = laneEl.getBoundingClientRect();
                        if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
                            const targetLane = parseInt(laneEl.dataset.lane || '0', 10);
                            if (!Number.isNaN(targetLane)) {
                                latest.lane = targetLane;
                            }
                        }
                    });
                }
            } else if (mode === 'trim-right') {
                let rawEnd = orig.start + Math.max(MIN_CLIP_DUR, orig.duration + dxSec);
                const snapEnd = findSnap(rawEnd);
                if (snapEnd !== null && snapEnd - orig.start >= MIN_CLIP_DUR) {
                    rawEnd = snapEnd;
                    snappedAt = snapEnd;
                }
                let newDur = Math.max(MIN_CLIP_DUR, rawEnd - orig.start);

                if (orig.type === 'video' || orig.type === 'audio') {
                    const maxDur = (orig.sourceDuration || orig.duration) - (orig.trimStart || 0);
                    newDur = Math.min(newDur, Math.max(MIN_CLIP_DUR, maxDur));
                    latest.duration = round2(newDur);
                    latest.trimEnd = round2((orig.trimStart || 0) + latest.duration);
                } else {
                    latest.duration = round2(Math.min(120, newDur));
                }
            } else if (mode === 'trim-left') {
                const maxShift = orig.duration - MIN_CLIP_DUR;
                let rawStart = Math.max(0, orig.start + Math.min(maxShift, dxSec));
                const snapStart = findSnap(rawStart);
                if (snapStart !== null && snapStart <= orig.start + maxShift) {
                    rawStart = Math.max(0, snapStart);
                    snappedAt = rawStart;
                }
                let shift = rawStart - orig.start;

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

            if (snappedAt !== null) showSnapLineAt(snappedAt);
            else hideSnapLine();

            state.tracks[trackName][clip.id] = latest;
            renderTimeline();
            renderInspector();
            updatePlayerAtPlayhead(false);
        };

        const onUp = async () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            hideSnapLine();
            state.isInteracting = false;
            await upsertClip(trackName, latest);
            updatePlayerAtPlayhead(true);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }

    // =========================================================================
    // Motore di Riproduzione Sequenziale Multi-Traccia (V1..Vn + A1..An + Titoli)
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

    function findClipAtTime(trackName, t, laneIdx = null) {
        return Object.values(state.tracks[trackName] || {}).find(
            (c) => (laneIdx === null || (c.lane || 0) === laneIdx)
                && t >= (c.start || 0)
                && t < (c.start || 0) + (c.duration || 0)
        ) || null;
    }

    // Restituisce la clip visiva attiva sulla traccia più alta (es. V2 copre V1)
    function findActiveVisualClip(t) {
        const matches = Object.values(state.tracks.visual || {}).filter(
            (c) => t >= (c.start || 0) && t < (c.start || 0) + (c.duration || 0)
        );
        if (!matches.length) return null;
        matches.sort((a, b) => (b.lane || 0) - (a.lane || 0));
        return matches[0];
    }

    // Pool dinamico di elementi <audio> per riprodurre simultaneamente A1, A2, A3, ...
    function getAudioPlayerForLane(laneIdx) {
        if (state.audioPlayers[laneIdx]) return state.audioPlayers[laneIdx];

        let el = null;
        if (laneIdx === 0 && dom.previewAudio) el = dom.previewAudio;
        else if (laneIdx === 1 && dom.previewAudio2) el = dom.previewAudio2;
        else {
            el = document.createElement('audio');
            el.preload = 'auto';
            el.crossOrigin = 'anonymous';
            dom.previewStage.appendChild(el);
        }

        const slot = {
            el,
            mediaId: null,
            clipId: null,
            pendingSeek: null,
            lastSeekTs: 0,
        };

        el.addEventListener('loadedmetadata', () => {
            applyVolumeState();
            if (slot.pendingSeek !== null) {
                try {
                    el.currentTime = slot.pendingSeek;
                    slot.lastSeekTs = performance.now();
                } catch { /* ignore */ }
                slot.pendingSeek = null;
            }
            if (state.isPlaying && el.paused && !el._playPending) {
                safePlayMedia(el);
            }
        });

        state.audioPlayers[laneIdx] = slot;
        return slot;
    }

    function setMediaAudioProps(el, muted, volume) {
        if (!el) return;
        if (el.muted !== muted) el.muted = muted;
        if (Math.abs(el.volume - volume) > 0.005) el.volume = volume;
    }

    function applyVolumeState(videoForceMute = null) {
        const dubMuted = state.isDubbing && dom.dubMuteBg && dom.dubMuteBg.checked;
        const globalMuted = state.isExporting || state.isMuted || state.volume <= 0 || dubMuted;
        const globalVol = state.volume;
        const visualClip = findActiveVisualClip(state.playhead);
        const shouldMuteVideo = videoForceMute !== null
            ? (globalMuted || videoForceMute)
            : (globalMuted || Boolean(visualClip && visualClip.muteVideoAudio));

        setMediaAudioProps(dom.previewVideo, shouldMuteVideo, globalVol);
        Object.entries(state.audioPlayers).forEach(([laneKey, slot]) => {
            const laneEff = getEffectiveLaneAudio(parseInt(laneKey, 10) || 0);
            const laneMuted = globalMuted || laneEff.muted;
            const laneVol = Math.max(0, Math.min(1, globalVol * laneEff.volume));
            setMediaAudioProps(slot.el, laneMuted, laneVol);
        });

        if (dom.btnMute && !state.isExporting) {
            const uiMuted = state.isMuted || state.volume <= 0;
            const nextIcon = uiMuted ? '🔇' : '🔊';
            if (dom.btnMute.textContent !== nextIcon) {
                dom.btnMute.textContent = nextIcon;
                dom.btnMute.setAttribute('aria-pressed', String(uiMuted));
            }
        }
        if (dom.volumeSlider && !state.isExporting) {
            const nextVal = String((state.isMuted || state.volume <= 0) ? 0 : state.volume);
            if (dom.volumeSlider.value !== nextVal) {
                dom.volumeSlider.value = nextVal;
            }
        }
    }

    function safePlayMedia(el, videoForceMute = null) {
        if (!el || el._playPending) return;
        applyVolumeState(videoForceMute);
        el._playPending = true;
        const p = el.play();
        if (p && typeof p.then === 'function') {
            p.then(() => {
                el._playPending = false;
            }).catch((err) => {
                el._playPending = false;
                if (err && err.name === 'NotAllowedError') {
                    setStatus('🔊 Il browser ha bloccato l\'audio automatico: premi ▶️ Play per attivare l\'audio.');
                }
            });
        } else {
            el._playPending = false;
        }
    }

    function syncVideoElement(clip, media, forceSeek) {
        const el = dom.previewVideo;
        const videoMute = Boolean(clip.muteVideoAudio);
        const targetTime = Math.max(0, (clip.trimStart || 0) + (state.playhead - clip.start));
        const mediaChanged = state.activeVideoMediaId !== media.id;
        const clipChanged = state.activeVideoClipId !== clip.id;

        if (mediaChanged || clipChanged || forceSeek) {
            applyVolumeState(videoMute);
        }

        if (mediaChanged) {
            state.activeVideoMediaId = media.id;
            state.activeVideoClipId = clip.id;
            state.pendingVideoSeek = targetTime;
            state.lastVideoSeekTs = performance.now();
            el._playPending = false;
            el.src = media.url;
            el.load();
            return;
        }

        state.activeVideoClipId = clip.id;
        if (el.readyState < 1) {
            state.pendingVideoSeek = targetTime;
            return;
        }

        const now = performance.now();
        const drift = Math.abs(el.currentTime - targetTime);
        const shouldSeek = forceSeek
            || clipChanged
            || (!state.isPlaying && drift > 0.08)
            || (state.isPlaying && !el.seeking && el.readyState >= 2 && drift > 0.65 && (now - state.lastVideoSeekTs) > 900);

        if (shouldSeek && !el.seeking) {
            try {
                el.currentTime = targetTime;
                state.lastVideoSeekTs = now;
            } catch { /* ignore */ }
        }

        if (state.isPlaying && el.paused && !el._playPending && el.readyState >= 2) {
            safePlayMedia(el, videoMute);
        } else if (!state.isPlaying && !el.paused) {
            el.pause();
        }
    }

    function syncAudioSlot(slot, clip, media, forceSeek) {
        const el = slot.el;
        const targetTime = Math.max(0, (clip.trimStart || 0) + (state.playhead - clip.start));
        const mediaChanged = slot.mediaId !== media.id;
        const clipChanged = slot.clipId !== clip.id;

        if (mediaChanged) {
            slot.mediaId = media.id;
            slot.clipId = clip.id;
            slot.pendingSeek = targetTime;
            slot.lastSeekTs = performance.now();
            el._playPending = false;
            el.src = media.url;
            el.load();
            return;
        }

        slot.clipId = clip.id;
        if (el.readyState < 1) {
            slot.pendingSeek = targetTime;
            return;
        }

        const now = performance.now();
        const drift = Math.abs(el.currentTime - targetTime);
        const shouldSeek = forceSeek
            || clipChanged
            || (!state.isPlaying && drift > 0.08)
            || (state.isPlaying && !el.seeking && el.readyState >= 2 && drift > 1.5 && (now - slot.lastSeekTs) > 1800);

        if (shouldSeek && !el.seeking) {
            try {
                el.currentTime = targetTime;
                slot.lastSeekTs = now;
            } catch { /* ignore */ }
        }

        if (state.isPlaying && el.paused && !el._playPending && el.readyState >= 2) {
            safePlayMedia(el);
        } else if (!state.isPlaying && !el.paused) {
            el.pause();
        }
    }

    function updatePlayerAtPlayhead(forceSeek) {
        const t = state.playhead;
        const visualClip = findActiveVisualClip(t);
        const titleClip = findClipAtTime('titles', t);

        // 1. Traccia Visiva (prende la clip più alta tra V1..Vn)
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
                syncVideoElement(visualClip, media, forceSeek);
            }
        } else {
            if (!dom.previewVideo.paused) dom.previewVideo.pause();
            state.activeVideoClipId = null;
            dom.previewVideo.hidden = true;
            dom.previewImage.hidden = true;
            dom.previewEmpty.hidden = Boolean(titleClip);
        }

        // 2. Tutte le Tracce Audio (A1..An simultanee!)
        for (let laneIdx = 0; laneIdx < state.audioLanes; laneIdx++) {
            const aClip = findClipAtTime('audio', t, laneIdx);
            if (aClip && aClip.mediaId && state.media[aClip.mediaId]) {
                const slot = getAudioPlayerForLane(laneIdx);
                syncAudioSlot(slot, aClip, state.media[aClip.mediaId], forceSeek);
            } else if (state.audioPlayers[laneIdx]) {
                const slot = state.audioPlayers[laneIdx];
                if (!slot.el.paused) slot.el.pause();
                slot.clipId = null;
            }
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

        if (next && total <= 0 && !state.isDubbing) {
            setStatus('Aggiungi almeno un video, una foto o un titolo sulla timeline!');
            return;
        }
        if (next && !state.isDubbing && total > 0 && state.playhead >= total - 0.05) {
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
            Object.values(state.audioPlayers).forEach((slot) => {
                if (!slot.el.paused) slot.el.pause();
            });
        }
    }

    function playbackTick(now) {
        if (!state.isPlaying) return;
        const dt = (now - state.lastFrameTs) / 1000;
        state.lastFrameTs = now;

        const total = getTotalDuration();
        state.playhead = round2(state.playhead + Math.min(dt, 0.1));

        // Durante il doppiaggio dal vivo, allunga la clip rossa in tempo reale su A2
        if (state.isDubbing && state.dubLiveClipEl) {
            const elapsed = Math.max(0.2, state.playhead - state.dubStartPlayhead);
            state.dubLiveClipEl.style.width = `${Math.max(24, elapsed * state.pxPerSec)}px`;
        }

        if (!state.isDubbing && total > 0 && state.playhead >= total) {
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
            if (state.isPlaying && dom.previewVideo.paused && !dom.previewVideo._playPending) {
                safePlayMedia(dom.previewVideo);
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
        if (dom.btnInspectorExtractAudio) {
            dom.btnInspectorExtractAudio.addEventListener('click', extractAudioFromSelectedVideo);
        }

        // Aggiungi traccia Video / Audio vuota
        if (dom.btnAddVideoTrack) {
            dom.btnAddVideoTrack.addEventListener('click', () => {
                if (state.visualLanes >= 5) {
                    setStatus('Hai già raggiunto il massimo di 5 tracce video!');
                    return;
                }
                state.visualLanes += 1;
                localStorage.setItem('kidcut_vlanes', String(state.visualLanes));
                renderTimeline();
                setStatus(`➕ Aggiunta traccia video vuota V${state.visualLanes}! Puoi trascinarci sopra qualsiasi video o foto.`);
            });
        }
        if (dom.btnAddAudioTrack) {
            dom.btnAddAudioTrack.addEventListener('click', () => {
                if (state.audioLanes >= 6) {
                    setStatus('Hai già raggiunto il massimo di 6 tracce audio!');
                    return;
                }
                state.audioLanes += 1;
                localStorage.setItem('kidcut_alanes', String(state.audioLanes));
                renderTimeline();
                setStatus(`➕ Aggiunta traccia audio vuota A${state.audioLanes}! Puoi spostarci sopra qualsiasi audio.`);
            });
        }

        // Bordi magnetici attivabili / disattivabili
        const syncSnapButtonUI = () => {
            if (!dom.btnToolSnap) return;
            dom.btnToolSnap.classList.toggle('is-on', state.snapEnabled);
            dom.btnToolSnap.setAttribute('aria-pressed', String(state.snapEnabled));
            dom.btnToolSnap.textContent = state.snapEnabled ? '🧲 Magnete: ON' : '🧲 Magnete: OFF';
        };
        const toggleSnap = () => {
            state.snapEnabled = !state.snapEnabled;
            localStorage.setItem('kidcut_snap', String(state.snapEnabled));
            syncSnapButtonUI();
            setStatus(state.snapEnabled
                ? '🧲 Bordi magnetici ATTIVI: le clip si agganciano tra loro e alla testina.'
                : '🧲 Bordi magnetici DISATTIVATI: spostamento e taglio liberi.');
        };
        syncSnapButtonUI();
        if (dom.btnToolSnap) {
            dom.btnToolSnap.addEventListener('click', toggleSnap);
        }

        const dubbingApi = setupLiveDubbing();
        setupVideoExporter();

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

        // Scorciatoie da tastiera (Space = Play/Pausa, S = Taglia, M = Magnete, Canc = Elimina)
        window.addEventListener('keydown', (e) => {
            if (dom.editorShell.hidden) return;
            if (dom.exportDialog && dom.exportDialog.open) return;
            const tag = (e.target && e.target.tagName) || '';
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

            if (e.code === 'Space') {
                e.preventDefault();
                if (state.isDubbing && dubbingApi) {
                    dubbingApi.stopAndSave();
                } else {
                    togglePlay();
                }
            } else if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                splitAtPlayhead();
            } else if (e.key === 'm' || e.key === 'M') {
                e.preventDefault();
                toggleSnap();
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                if (state.selectedClip && !state.isDubbing) {
                    e.preventDefault();
                    deleteSelectedClip();
                }
            }
        });
    }

    // =========================================================================
    // Doppiaggio dal Vivo (Registra Audio mentre il Video gira sulla Timeline!)
    // =========================================================================
    function setupLiveDubbing() {
        if (!dom.btnToolRecord || !dom.dubbingBar) return null;

        let mediaRecorder = null;
        let mediaStream = null;
        let audioCtx = null;
        let analyser = null;
        let meterRaf = null;
        let timerInterval = null;
        let chunks = [];
        let recStartTs = 0;
        let chosenMime = '';
        let saveOnStop = false;

        function pickMimeType() {
            if (typeof MediaRecorder === 'undefined') return '';
            const candidates = [
                'audio/webm;codecs=opus',
                'audio/webm',
                'audio/mp4',
                'audio/ogg;codecs=opus',
            ];
            for (const c of candidates) {
                if (MediaRecorder.isTypeSupported(c)) return c;
            }
            return '';
        }

        function cleanupMic() {
            if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
            if (meterRaf) { cancelAnimationFrame(meterRaf); meterRaf = null; }
            if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; analyser = null; }
            if (mediaStream) {
                mediaStream.getTracks().forEach((tr) => tr.stop());
                mediaStream = null;
            }
            if (state.dubLiveClipEl) {
                state.dubLiveClipEl.remove();
                state.dubLiveClipEl = null;
            }
            if (dom.dubMeterFill) dom.dubMeterFill.style.width = '0%';
            state.isDubbing = false;
            dom.dubbingBar.hidden = true;
            dom.btnToolRecord.textContent = '🎙️ Doppiaggio (REC)';
            dom.btnToolRecord.disabled = false;
            applyVolumeState();
        }

        async function startDubbing() {
            if (state.isDubbing || state.isExporting) return;
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
                setStatus('❌ Il microfono non è disponibile (assicurati di aprire il sito in HTTPS).');
                return;
            }

            if (state.isPlaying) togglePlay(false);

            try {
                setStatus('🎙️ Richiesta accesso al microfono...');
                mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                chosenMime = pickMimeType();
                chunks = [];
                saveOnStop = false;

                mediaRecorder = chosenMime
                    ? new MediaRecorder(mediaStream, { mimeType: chosenMime })
                    : new MediaRecorder(mediaStream);

                mediaRecorder.ondataavailable = (ev) => {
                    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
                };

                const startPos = round2(state.playhead);
                state.dubStartPlayhead = startPos;
                state.isDubbing = true;

                mediaRecorder.onstop = async () => {
                    const shouldSave = saveOnStop;
                    const finalMime = chosenMime || (mediaRecorder && mediaRecorder.mimeType) || 'audio/webm';
                    const recordedDuration = Math.max(0.5, round2((Date.now() - recStartTs) / 1000));
                    const blob = new Blob(chunks, { type: finalMime });
                    cleanupMic();

                    if (!shouldSave || blob.size === 0) {
                        setStatus('Doppiaggio annullato.');
                        return;
                    }

                    await saveDubbingBlob(blob, recordedDuration, startPos);
                };

                // Misuratore livello microfono in tempo reale
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    audioCtx = new AudioCtx();
                    const src = audioCtx.createMediaStreamSource(mediaStream);
                    analyser = audioCtx.createAnalyser();
                    analyser.fftSize = 256;
                    src.connect(analyser);
                    const dataArr = new Uint8Array(analyser.frequencyBinCount);
                    const drawMeter = () => {
                        if (!analyser) return;
                        analyser.getByteTimeDomainData(dataArr);
                        let peak = 0;
                        for (let i = 0; i < dataArr.length; i++) {
                            const v = Math.abs(dataArr[i] - 128) / 128;
                            if (v > peak) peak = v;
                        }
                        if (dom.dubMeterFill) {
                            dom.dubMeterFill.style.width = `${Math.min(100, Math.round(peak * 220))}%`;
                        }
                        meterRaf = requestAnimationFrame(drawMeter);
                    };
                    meterRaf = requestAnimationFrame(drawMeter);
                } catch { /* ignore */ }

                // Mostra barra doppiaggio + clip rossa in crescita su Traccia A2
                dom.dubbingBar.hidden = false;
                dom.dubTimer.textContent = '00:00';
                dom.btnToolRecord.textContent = '⏹️ Ferma REC';

                const a2Lane = getTrackLaneElement('audio', 1);
                if (a2Lane) {
                    const liveEl = document.createElement('div');
                    liveEl.className = 'tl-clip clip-recording-live';
                    liveEl.style.left = `${startPos * state.pxPerSec}px`;
                    liveEl.style.width = '24px';
                    liveEl.textContent = '🔴 Registrazione...';
                    a2Lane.appendChild(liveEl);
                    state.dubLiveClipEl = liveEl;
                }

                // Avvia registrazione + riproduzione del video sincronizzata!
                mediaRecorder.start(200);
                recStartTs = Date.now();
                togglePlay(true);
                setStatus('🔴 Doppiaggio attivo! Parla mentre guardi il video — premi ⏹️ Ferma & Salva o Barra Spaziatrice per finire.');

                timerInterval = setInterval(() => {
                    const elapsed = Math.floor((Date.now() - recStartTs) / 1000);
                    const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
                    const ss = String(elapsed % 60).padStart(2, '0');
                    dom.dubTimer.textContent = `${mm}:${ss}`;
                }, 250);
            } catch {
                cleanupMic();
                setStatus('❌ Permesso microfono negato o non trovato. Consenti il microfono nel browser e riprova.');
            }
        }

        function stopAndSave() {
            if (!state.isDubbing || !mediaRecorder) return;
            saveOnStop = true;
            if (state.isPlaying) togglePlay(false);
            if (mediaRecorder.state === 'recording') {
                mediaRecorder.stop();
            }
        }

        function cancelDubbing() {
            if (!state.isDubbing || !mediaRecorder) return;
            saveOnStop = false;
            if (state.isPlaying) togglePlay(false);
            if (mediaRecorder.state === 'recording') {
                mediaRecorder.stop();
            } else {
                cleanupMic();
            }
        }

        async function saveDubbingBlob(blob, duration, startTime) {
            setStatus('⬆️ Salvataggio doppiaggio in corso...');
            try {
                const who = state.session && state.session.user ? state.session.user.name : 'Voce';
                const now = new Date();
                const hhmm = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
                const displayName = `Doppiaggio ${who} ${hhmm}`;
                const isMp4 = (blob.type || '').includes('mp4');
                const ext = isMp4 ? 'm4a' : 'webm';
                const fileName = `${displayName.replace(/[^a-zA-Z0-9 _-]/g, '')}.${ext}`;
                const file = new File([blob], fileName, { type: blob.type || (isMp4 ? 'audio/mp4' : 'audio/webm') });

                let fileUrl = '';
                if (state.session.storageMode === 'firebase_storage' && state.storage) {
                    const storageName = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
                    const ref = state.storage.ref(`media/${storageName}`);
                    const task = ref.put(file);
                    await new Promise((resolve, reject) => {
                        task.on('state_changed',
                            (snap) => {
                                const pct = Math.round((snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100);
                                setStatus(`☁️ Salvataggio doppiaggio ${pct}%...`);
                            },
                            reject,
                            resolve
                        );
                    });
                    fileUrl = await ref.getDownloadURL();
                } else {
                    const res = await uploadToLocalPhp(file, null, (pct) => {
                        setStatus(`⬆️ Salvataggio doppiaggio ${pct}%...`);
                    }, 'audio');
                    fileUrl = res.url;
                }

                const mediaId = 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                const mediaItem = {
                    id: mediaId,
                    type: 'audio',
                    name: displayName,
                    url: fileUrl,
                    thumbnailUrl: null,
                    duration,
                    uploadedBy: state.session.user.id,
                    uploadedByName: state.session.user.name,
                    uploadedByColor: state.session.user.color,
                    createdAt: Date.now(),
                };

                await saveMediaItem(mediaItem);
                await addMediaToTimeline(mediaItem, startTime, 1);
                setStatus(`✅ Doppiaggio "${displayName}" salvato sulla Traccia A2 da ${startTime.toFixed(1)}s!`);
            } catch (err) {
                setStatus('❌ Errore salvataggio doppiaggio: ' + (err.message || 'Riprova'));
            }
        }

        dom.btnToolRecord.addEventListener('click', () => {
            if (state.isDubbing) stopAndSave();
            else startDubbing();
        });
        dom.btnDubStop.addEventListener('click', stopAndSave);
        dom.btnDubCancel.addEventListener('click', cancelDubbing);
        if (dom.dubMuteBg) {
            dom.dubMuteBg.addEventListener('change', () => applyVolumeState());
        }

        return { stopAndSave, cancelDubbing };
    }

    // =========================================================================
    // Esportazione Timeline come Video Completo (Canvas + Web Audio Multi-Track)
    // =========================================================================
    function setupVideoExporter() {
        if (!dom.btnOpenExport || !dom.exportDialog) return;

        let exportAudioCtx = null;
        let scheduledNodes = [];
        let preloadedImages = new Map();
        let activeRecorder = null;
        let exportRaf = null;
        let exportDownloadUrl = null;
        let exportAborted = false;

        function stopExportAudio() {
            scheduledNodes.forEach((node) => {
                try { node.stop(); } catch { /* ignore */ }
                try { node.disconnect(); } catch { /* ignore */ }
            });
            scheduledNodes = [];
            if (exportAudioCtx) {
                exportAudioCtx.close().catch(() => {});
                exportAudioCtx = null;
            }
        }

        function pickVideoMimeType() {
            if (typeof MediaRecorder === 'undefined') return '';
            const candidates = [
                'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
                'video/mp4',
                'video/webm;codecs=vp9,opus',
                'video/webm;codecs=vp8,opus',
                'video/webm',
            ];
            for (const c of candidates) {
                if (MediaRecorder.isTypeSupported(c)) return c;
            }
            return '';
        }

        function drawContained(ctx, mediaEl, mediaW, mediaH, canvasW, canvasH) {
            if (!mediaW || !mediaH) return;
            const scale = Math.min(canvasW / mediaW, canvasH / mediaH);
            const dw = mediaW * scale;
            const dh = mediaH * scale;
            const dx = (canvasW - dw) / 2;
            const dy = (canvasH - dh) / 2;
            ctx.drawImage(mediaEl, dx, dy, dw, dh);
        }

        function drawTitleOnCanvas(ctx, titleClip, w, h) {
            const sizeRatio = { sm: 0.045, md: 0.062, lg: 0.082, xl: 0.105 }[titleClip.size || 'lg'] || 0.082;
            const fontSize = Math.round(h * sizeRatio);
            const fontFamily = titleClip.font || "'Fredoka', sans-serif";

            if (titleClip.bgStyle === 'full') {
                const grad = ctx.createLinearGradient(0, 0, w, h);
                grad.addColorStop(0, '#312e81');
                grad.addColorStop(1, '#701a75');
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
            }

            ctx.save();
            ctx.font = `700 ${fontSize}px ${fontFamily}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const maxTextW = w * 0.84;
            const paragraphs = String(titleClip.text || '').split('\n');
            const lines = [];
            paragraphs.forEach((p) => {
                const words = p.split(' ');
                let current = '';
                words.forEach((word) => {
                    const test = current ? `${current} ${word}` : word;
                    if (ctx.measureText(test).width > maxTextW && current) {
                        lines.push(current);
                        current = word;
                    } else {
                        current = test;
                    }
                });
                lines.push(current);
            });

            const lineHeight = fontSize * 1.22;
            const totalTextH = lines.length * lineHeight;
            let maxLineW = 0;
            lines.forEach((ln) => {
                const mw = ctx.measureText(ln).width;
                if (mw > maxLineW) maxLineW = mw;
            });

            let centerY = h / 2;
            if (titleClip.position === 'top') centerY = h * 0.12 + totalTextH / 2;
            else if (titleClip.position === 'bottom') centerY = h * 0.88 - totalTextH / 2;

            if (titleClip.bgStyle === 'pill' && maxLineW > 0) {
                const padX = fontSize * 0.65;
                const padY = fontSize * 0.35;
                const bx = (w - maxLineW) / 2 - padX;
                const by = centerY - totalTextH / 2 - padY;
                const bw = maxLineW + padX * 2;
                const bh = totalTextH + padY * 2;
                const r = Math.min(24, bh / 3);

                ctx.fillStyle = 'rgba(15, 12, 41, 0.78)';
                ctx.beginPath();
                ctx.roundRect(bx, by, bw, bh, r);
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
                ctx.lineWidth = Math.max(2, h * 0.004);
                ctx.stroke();
            }

            ctx.fillStyle = titleClip.color || '#ffffff';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
            ctx.shadowBlur = Math.round(fontSize * 0.22);
            ctx.shadowOffsetY = Math.round(fontSize * 0.06);

            const startY = centerY - totalTextH / 2 + lineHeight / 2;
            lines.forEach((ln, idx) => {
                ctx.fillText(ln, w / 2, startY + idx * lineHeight);
            });
            ctx.restore();
        }

        function drawExportFrame(ctx, w, h) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, w, h);

            const visualClip = findActiveVisualClip(state.playhead);
            const titleClip = findClipAtTime('titles', state.playhead);

            if (visualClip && visualClip.mediaId && state.media[visualClip.mediaId]) {
                try {
                    if (visualClip.type === 'video' && dom.previewVideo.readyState >= 2) {
                        drawContained(ctx, dom.previewVideo, dom.previewVideo.videoWidth, dom.previewVideo.videoHeight, w, h);
                    } else if (visualClip.type === 'image') {
                        const img = preloadedImages.get(visualClip.mediaId) || dom.previewImage;
                        if (img && img.complete && img.naturalWidth > 0) {
                            drawContained(ctx, img, img.naturalWidth, img.naturalHeight, w, h);
                        }
                    }
                } catch { /* ignore CORS taint frame error */ }
            }

            if (titleClip) {
                drawTitleOnCanvas(ctx, titleClip, w, h);
            }
        }

        async function prepareExportAssets(audioCtx, totalDuration) {
            // 1. Precarica tutte le immagini usate su V1
            preloadedImages = new Map();
            const visualClips = Object.values(state.tracks.visual || {});
            const imgIds = [...new Set(visualClips.filter((c) => c.type === 'image' && c.mediaId).map((c) => c.mediaId))];
            await Promise.all(imgIds.map((id) => new Promise((resolve) => {
                const m = state.media[id];
                if (!m) { resolve(); return; }
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => { preloadedImages.set(id, img); resolve(); };
                img.onerror = () => resolve();
                img.src = m.url;
            })));

            // 2. Raccogli TUTTE le clip audio (Traccia A1 + Traccia A2 + eventuali video non silenziati su V1)
            const allAudioClips = [
                ...Object.values(state.tracks.audio || {}),
                ...visualClips.filter((c) => c.type === 'video' && !c.muteVideoAudio),
            ].filter((c) => c.mediaId && state.media[c.mediaId]);

            // Decodifica ogni file audio unico in AudioBuffer (mix perfetto multi-traccia senza glitch!)
            const bufferCache = new Map();
            const uniqueMediaIds = [...new Set(allAudioClips.map((c) => c.mediaId))];

            for (let i = 0; i < uniqueMediaIds.length; i++) {
                if (exportAborted) return { audioClips: [], bufferCache };
                const mId = uniqueMediaIds[i];
                const media = state.media[mId];
                dom.exportStatus.textContent = `🎵 Preparazione audio (${i + 1}/${uniqueMediaIds.length})...`;
                try {
                    const resp = await fetch(media.url);
                    if (!resp.ok) continue;
                    const arrBuf = await resp.arrayBuffer();
                    const decoded = await audioCtx.decodeAudioData(arrBuf);
                    bufferCache.set(mId, decoded);
                } catch {
                    // Se un file non contiene traccia audio o non è decodificabile, lo saltiamo senza bloccare l'export
                }
            }

            return { audioClips: allAudioClips, bufferCache };
        }

        function resetExportUI() {
            if (exportRaf) { cancelAnimationFrame(exportRaf); exportRaf = null; }
            stopExportAudio();
            if (exportDownloadUrl) {
                URL.revokeObjectURL(exportDownloadUrl);
                exportDownloadUrl = null;
            }
            state.isExporting = false;
            exportAborted = false;
            dom.exportSettings.hidden = false;
            dom.exportProgressWrap.hidden = true;
            dom.exportDoneWrap.hidden = true;
            dom.btnExportStart.hidden = false;
            dom.btnExportStart.disabled = false;
            dom.btnExportCancel.textContent = 'Chiudi';
            dom.exportProgress.value = 0;

            const baseTitle = (state.session && state.session.projectTitle) || 'Il_Nostro_Film';
            dom.exportFilename.value = baseTitle.replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'Il_Nostro_Film';
        }

        function closeExportDialog() {
            if (state.isExporting) {
                exportAborted = true;
                stopExportAudio();
                if (activeRecorder && activeRecorder.state === 'recording') {
                    try { activeRecorder.stop(); } catch { /* ignore */ }
                }
                togglePlay(false);
            }
            resetExportUI();
            if (dom.exportDialog.open) dom.exportDialog.close();
        }

        dom.btnOpenExport.addEventListener('click', () => {
            if (state.isDubbing) {
                setStatus('Ferma prima il doppiaggio in corso per esportare il video.');
                return;
            }
            if (getTotalDuration() <= 0) {
                setStatus('Aggiungi almeno un video, una foto o un titolo sulla timeline prima di esportare!');
                return;
            }
            if (state.isPlaying) togglePlay(false);
            resetExportUI();
            dom.exportDialog.showModal();
        });

        dom.btnExportClose.addEventListener('click', closeExportDialog);
        dom.btnExportCancel.addEventListener('click', closeExportDialog);
        dom.exportDialog.addEventListener('cancel', (e) => {
            e.preventDefault();
            closeExportDialog();
        });

        dom.btnExportStart.addEventListener('click', async () => {
            const total = getTotalDuration();
            if (total <= 0) return;

            if (typeof MediaRecorder === 'undefined' || !dom.exportCanvas.captureStream) {
                dom.exportProgressWrap.hidden = false;
                dom.exportStatus.textContent = '❌ Il tuo browser non supporta l\'esportazione video diretta. Prova con Chrome, Edge o Safari aggiornato.';
                return;
            }

            const [wStr, hStr] = (dom.exportResolution.value || '1280x720').split('x');
            const width = parseInt(wStr, 10) || 1280;
            const height = parseInt(hStr, 10) || 720;
            dom.exportCanvas.width = width;
            dom.exportCanvas.height = height;
            const ctx = dom.exportCanvas.getContext('2d');

            dom.exportSettings.hidden = true;
            dom.exportDoneWrap.hidden = true;
            dom.exportProgressWrap.hidden = false;
            dom.btnExportStart.hidden = true;
            dom.btnExportCancel.textContent = 'Annulla Esportazione';
            dom.exportProgress.value = 0;
            dom.exportStatus.textContent = 'Preparazione video e tutte le tracce audio...';

            try {
                stopExportAudio();
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                exportAudioCtx = new AudioCtx();
                if (exportAudioCtx.state === 'suspended') {
                    await exportAudioCtx.resume();
                }

                const { audioClips, bufferCache } = await prepareExportAssets(exportAudioCtx, total);
                if (exportAborted) return;

                // Mixer Web Audio dedicato: somma TUTTE le clip di A1 + A2 senza glitch!
                const exportAudioDest = exportAudioCtx.createMediaStreamDestination();
                const masterGain = exportAudioCtx.createGain();
                masterGain.gain.value = 1.0;
                masterGain.connect(exportAudioDest);
                // Riproduce il mix anche negli altoparlanti durante l'export
                masterGain.connect(exportAudioCtx.destination);

                // Keepalive silenzioso continuo per evitare che MediaRecorder chiuda la traccia audio nei silenzi
                const silentBuf = exportAudioCtx.createBuffer(1, exportAudioCtx.sampleRate, exportAudioCtx.sampleRate);
                const keepAlive = exportAudioCtx.createBufferSource();
                keepAlive.buffer = silentBuf;
                keepAlive.loop = true;
                keepAlive.connect(masterGain);
                scheduledNodes.push(keepAlive);

                const canvasStream = dom.exportCanvas.captureStream(30);
                const tracks = [
                    ...canvasStream.getVideoTracks(),
                    ...exportAudioDest.stream.getAudioTracks(),
                ];
                const combinedStream = new MediaStream(tracks);

                const mimeType = pickVideoMimeType();
                const options = mimeType
                    ? { mimeType, videoBitsPerSecond: width >= 1920 ? 5000000 : 3000000 }
                    : { videoBitsPerSecond: 3000000 };

                const exportChunks = [];
                activeRecorder = new MediaRecorder(combinedStream, options);
                activeRecorder.ondataavailable = (ev) => {
                    if (ev.data && ev.data.size > 0) exportChunks.push(ev.data);
                };

                activeRecorder.onstop = () => {
                    if (exportRaf) { cancelAnimationFrame(exportRaf); exportRaf = null; }
                    stopExportAudio();
                    state.isExporting = false;
                    applyVolumeState();

                    if (exportAborted) return;

                    const finalMime = mimeType || (activeRecorder && activeRecorder.mimeType) || 'video/webm';
                    const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
                    const safeName = (dom.exportFilename.value || 'Il_Nostro_Film').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Il_Nostro_Film';
                    const fullFileName = `${safeName}.${ext}`;

                    const blob = new Blob(exportChunks, { type: finalMime });
                    if (exportDownloadUrl) URL.revokeObjectURL(exportDownloadUrl);
                    exportDownloadUrl = URL.createObjectURL(blob);

                    dom.exportProgress.value = 100;
                    dom.exportStatus.textContent = `✅ Completato! (${(blob.size / (1024 * 1024)).toFixed(1)} MB — ${ext.toUpperCase()})`;
                    dom.exportDownloadLink.href = exportDownloadUrl;
                    dom.exportDownloadLink.download = fullFileName;
                    dom.exportDownloadLink.textContent = `⬇️ Scarica ${fullFileName}`;
                    dom.exportDoneWrap.hidden = false;
                    dom.btnExportCancel.textContent = 'Chiudi';

                    dom.exportDownloadLink.click();
                };

                state.isExporting = true;
                exportAborted = false;
                applyVolumeState(); // Silenzia i tag DOM <audio>/<video> durante l'export (suona il mixer Web Audio)
                setPlayhead(0, true);
                drawExportFrame(ctx, width, height);

                // Schedula con precisione al millisecondo TUTTE le clip di A1 e A2
                const startAudioAt = exportAudioCtx.currentTime + 0.08;
                keepAlive.start(startAudioAt);
                audioClips.forEach((clip) => {
                    const buf = bufferCache.get(clip.mediaId);
                    if (!buf) return;

                    // Rispetta Mute, Solo e Volume della traccia audio anche nel video esportato!
                    let clipGainVal = 1;
                    if (clip.type === 'audio') {
                        const laneEff = getEffectiveLaneAudio(clip.lane || 0);
                        if (laneEff.muted || laneEff.volume <= 0) return;
                        clipGainVal = laneEff.volume;
                    }

                    const offset = Math.max(0, Math.min(clip.trimStart || 0, Math.max(0, buf.duration - 0.05)));
                    const maxPlayable = Math.max(0, buf.duration - offset);
                    const dur = Math.min(clip.duration || maxPlayable, maxPlayable);
                    if (dur <= 0.02) return;

                    const src = exportAudioCtx.createBufferSource();
                    src.buffer = buf;
                    const clipGain = exportAudioCtx.createGain();
                    clipGain.gain.value = clipGainVal;
                    src.connect(clipGain);
                    clipGain.connect(masterGain);
                    src.start(startAudioAt + Math.max(0, clip.start || 0), offset, dur);
                    scheduledNodes.push(src);
                });

                activeRecorder.start(250);
                togglePlay(true);

                const renderLoop = () => {
                    if (!state.isExporting || exportAborted) return;

                    drawExportFrame(ctx, width, height);
                    const pct = Math.min(100, Math.round((state.playhead / Math.max(0.1, total)) * 100));
                    dom.exportProgress.value = pct;
                    dom.exportStatus.textContent = `🎬 Esportazione ${pct}% (${formatTimecode(state.playhead)} / ${formatTimecode(total)})`;

                    if (!state.isPlaying || state.playhead >= total) {
                        drawExportFrame(ctx, width, height);
                        if (activeRecorder && activeRecorder.state === 'recording') {
                            activeRecorder.stop();
                        }
                        return;
                    }
                    exportRaf = requestAnimationFrame(renderLoop);
                };

                exportRaf = requestAnimationFrame(renderLoop);
            } catch (err) {
                stopExportAudio();
                state.isExporting = false;
                togglePlay(false);
                applyVolumeState();
                dom.exportStatus.textContent = '❌ Errore esportazione: ' + (err.message || 'Riprova');
                dom.btnExportCancel.textContent = 'Chiudi';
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
