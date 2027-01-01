<?php
/**
 * KidCut Studio - Pannello di Amministrazione (Solo Genitore/Admin)
 *
 * Area protetta da password PHP (bcrypt) per:
 * 1. Inserire e salvare le credenziali Firebase (RTDB + Storage) lato server in config/settings.json
 * 2. Configurare i profili delle 2 bambine (Nome, Avatar, Colore distintivo, PIN)
 * 3. Generare il QR Code per l'upload veloce da cellulare
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/config.php';

start_secure_session();
$config = load_config();
$csrf = get_csrf_token();
$message = '';
$messageType = 'info'; // 'success' | 'error' | 'info'

$needsSetup = empty($config['adminPasswordHash']);
$isAdmin = !empty($_SESSION['is_admin']) && $_SESSION['is_admin'] === true && !$needsSetup;

// Gestione azioni POST
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $postedCsrf = $_POST['csrf_token'] ?? '';
    if (!verify_csrf_token(is_string($postedCsrf) ? $postedCsrf : null)) {
        $message = 'Sessione scaduta o token di sicurezza non valido. Riprova.';
        $messageType = 'error';
    } else {
        $formAction = (string)($_POST['form_action'] ?? '');

        // 1. Prima configurazione password Admin
        if ($formAction === 'setup_admin' && $needsSetup) {
            $pass1 = (string)($_POST['password'] ?? '');
            $pass2 = (string)($_POST['password_confirm'] ?? '');
            if (strlen($pass1) < 6) {
                $message = 'La password deve avere almeno 6 caratteri.';
                $messageType = 'error';
            } elseif ($pass1 !== $pass2) {
                $message = 'Le due password non coincidono.';
                $messageType = 'error';
            } else {
                $config['adminPasswordHash'] = password_hash($pass1, PASSWORD_DEFAULT);
                save_config($config);
                session_regenerate_id(true);
                $_SESSION['is_admin'] = true;
                $needsSetup = false;
                $isAdmin = true;
                $message = 'Password amministratore creata! Ora puoi configurare Firebase e i profili delle bambine.';
                $messageType = 'success';
            }
        }

        // 2. Login Admin
        elseif ($formAction === 'login_admin' && !$needsSetup) {
            $pass = (string)($_POST['password'] ?? '');
            if (password_verify($pass, (string)$config['adminPasswordHash'])) {
                session_regenerate_id(true);
                $_SESSION['is_admin'] = true;
                $isAdmin = true;
                $message = 'Accesso effettuato correttamente.';
                $messageType = 'success';
            } else {
                usleep(300000);
                $message = 'Password amministratore errata.';
                $messageType = 'error';
            }
        }

        // 3. Logout Admin
        elseif ($formAction === 'logout_admin') {
            unset($_SESSION['is_admin']);
            $isAdmin = false;
            $message = 'Sei uscito dal pannello di amministrazione.';
            $messageType = 'info';
        }

        // 4. Salvataggio credenziali Cloud / Firebase
        elseif ($formAction === 'save_cloud' && $isAdmin) {
            $config['projectTitle'] = trim((string)($_POST['project_title'] ?? 'Il Nostro Film')) ?: 'Il Nostro Film';
            $storageMode = (string)($_POST['storage_mode'] ?? 'local_php');
            $config['storageMode'] = in_array($storageMode, ['firebase_storage', 'local_php'], true)
                ? $storageMode
                : 'local_php';

            $fields = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
            foreach ($fields as $f) {
                $config['firebase'][$f] = trim((string)($_POST['fb_' . $f] ?? ''));
            }

            if (save_config($config)) {
                $message = 'Impostazioni Cloud e Firebase salvate in modo sicuro sul server!';
                $messageType = 'success';
            } else {
                $message = 'Errore nel salvataggio di config/settings.json. Verifica i permessi di scrittura della cartella config/.';
                $messageType = 'error';
            }
        }

        // 5. Salvataggio profili delle 2 bambine
        elseif ($formAction === 'save_kids' && $isAdmin) {
            $updatedKids = [];
            $errors = [];

            for ($i = 0; $i < 2; $i++) {
                $existing = $config['kids'][$i] ?? [
                    'id' => 'kid_' . ($i + 1),
                    'name' => 'Bambina ' . ($i + 1),
                    'avatar' => $i === 0 ? '🦄' : '🦋',
                    'color' => $i === 0 ? '#ff4d94' : '#00b4d8',
                    'pinHash' => password_hash($i === 0 ? '1234' : '5678', PASSWORD_DEFAULT),
                ];

                $name = trim((string)($_POST['kid_name'][$i] ?? $existing['name']));
                $avatar = trim((string)($_POST['kid_avatar'][$i] ?? $existing['avatar']));
                $color = trim((string)($_POST['kid_color'][$i] ?? $existing['color']));
                $newPin = trim((string)($_POST['kid_pin'][$i] ?? ''));

                if ($name === '') {
                    $errors[] = 'Il nome del profilo ' . ($i + 1) . ' non può essere vuoto.';
                }
                if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
                    $color = $existing['color'];
                }
                $pinHash = $existing['pinHash'];
                if ($newPin !== '') {
                    if (!preg_match('/^\d{4,6}$/', $newPin)) {
                        $errors[] = 'Il PIN di ' . ($name ?: 'Profilo ' . ($i + 1)) . ' deve contenere da 4 a 6 cifre.';
                    } else {
                        $pinHash = password_hash($newPin, PASSWORD_DEFAULT);
                    }
                }

                $updatedKids[] = [
                    'id' => $existing['id'],
                    'name' => $name ?: $existing['name'],
                    'avatar' => $avatar ?: $existing['avatar'],
                    'color' => $color,
                    'pinHash' => $pinHash,
                ];
            }

            if (!empty($errors)) {
                $message = implode(' ', $errors);
                $messageType = 'error';
            } else {
                $config['kids'] = $updatedKids;
                if (save_config($config)) {
                    $message = 'Profili delle bambine aggiornati con successo!';
                    $messageType = 'success';
                } else {
                    $message = 'Impossibile salvare i profili. Controlla i permessi di config/.';
                    $messageType = 'error';
                }
            }
        }

        // 6. Cambio password Admin
        elseif ($formAction === 'change_admin_password' && $isAdmin) {
            $current = (string)($_POST['current_password'] ?? '');
            $new1 = (string)($_POST['new_password'] ?? '');
            $new2 = (string)($_POST['new_password_confirm'] ?? '');

            if (!password_verify($current, (string)$config['adminPasswordHash'])) {
                $message = 'La password attuale non è corretta.';
                $messageType = 'error';
            } elseif (strlen($new1) < 6) {
                $message = 'La nuova password deve avere almeno 6 caratteri.';
                $messageType = 'error';
            } elseif ($new1 !== $new2) {
                $message = 'La nuova password e la conferma non coincidono.';
                $messageType = 'error';
            } else {
                $config['adminPasswordHash'] = password_hash($new1, PASSWORD_DEFAULT);
                save_config($config);
                $message = 'Password amministratore aggiornata con successo!';
                $messageType = 'success';
            }
        }
    }
}

$rtdbReady = is_firebase_rtdb_configured($config);
$storageReady = is_firebase_storage_active($config);
$uploadUrl = get_upload_page_url();
$avatarPresets = ['🦄', '🦋', '🐼', '🦊', '🐱', '🐰', '🌟', '🎨', '🎬', '🌈', '🍓', '🚀'];
?>
<!DOCTYPE html>
<html lang="it">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Pannello Genitore / Admin — KidCut Studio</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css">
</head>
<body class="page-admin">
    <header class="admin-topbar">
        <div class="brand">
            <span class="brand-icon" aria-hidden="true">🎬</span>
            <div>
                <h1 class="brand-title">KidCut Studio — Area Genitore</h1>
                <p class="brand-subtitle">Gestione sicura credenziali Cloud e profili bambine</p>
            </div>
        </div>
        <nav class="admin-nav" aria-label="Navigazione rapida">
            <a href="index.php" class="btn btn-secondary">🎞️ Vai all'Editor</a>
            <a href="upload.php" class="btn btn-secondary">📱 Pagina Upload</a>
            <?php if ($isAdmin): ?>
                <form method="POST" action="admin.php" class="inline-form">
                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                    <input type="hidden" name="form_action" value="logout_admin">
                    <button type="submit" class="btn btn-danger-outline">Esci</button>
                </form>
            <?php endif; ?>
        </nav>
    </header>

    <main class="admin-container">
        <?php if ($message !== ''): ?>
            <div class="alert alert-<?= h($messageType) ?>" role="status" aria-live="polite">
                <?= h($message) ?>
            </div>
        <?php endif; ?>

        <?php if ($needsSetup): ?>
            <!-- PRIMO AVVIO: Creazione Password Admin -->
            <section class="card auth-card" aria-labelledby="setup-heading">
                <h2 id="setup-heading">🔐 Prima Configurazione Amministratore</h2>
                <p class="muted">
                    Benvenuto! Imposta una password segreta per proteggere questo pannello.
                    Le bambine accederanno all'editor solo con il loro PIN semplice e non vedranno mai le credenziali Cloud.
                </p>
                <form method="POST" action="admin.php" class="stack-form">
                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                    <input type="hidden" name="form_action" value="setup_admin">

                    <div class="field">
                        <label for="setup-pass">Password Amministratore <span aria-hidden="true">*</span></label>
                        <div class="password-wrap">
                            <input type="password" id="setup-pass" name="password" autocomplete="new-password" minlength="6" required>
                            <button type="button" class="btn-icon toggle-pass" data-target="setup-pass" aria-pressed="false" aria-label="Mostra password">👁️</button>
                        </div>
                        <span class="hint">Almeno 6 caratteri.</span>
                    </div>

                    <div class="field">
                        <label for="setup-pass2">Conferma Password <span aria-hidden="true">*</span></label>
                        <input type="password" id="setup-pass2" name="password_confirm" autocomplete="new-password" minlength="6" required>
                    </div>

                    <button type="submit" class="btn btn-primary btn-lg">Crea Password e Accedi</button>
                </form>
            </section>

        <?php elseif (!$isAdmin): ?>
            <!-- LOGIN ADMIN -->
            <section class="card auth-card" aria-labelledby="login-heading">
                <h2 id="login-heading">🔐 Accesso Genitore / Admin</h2>
                <p class="muted">Inserisci la password amministratore per gestire Firebase e i profili delle bambine.</p>
                <form method="POST" action="admin.php" class="stack-form">
                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                    <input type="hidden" name="form_action" value="login_admin">

                    <div class="field">
                        <label for="admin-pass">Password Amministratore</label>
                        <div class="password-wrap">
                            <input type="password" id="admin-pass" name="password" autocomplete="current-password" required autofocus>
                            <button type="button" class="btn-icon toggle-pass" data-target="admin-pass" aria-pressed="false" aria-label="Mostra password">👁️</button>
                        </div>
                    </div>

                    <button type="submit" class="btn btn-primary btn-lg">Accedi al Pannello</button>
                </form>
            </section>

        <?php else: ?>
            <!-- DASHBOARD AMMINISTRATORE -->
            <div class="status-strip">
                <div class="status-pill <?= $rtdbReady ? 'is-ok' : 'is-warn' ?>">
                    <span><?= $rtdbReady ? '✅' : '⚠️' ?></span>
                    <span>
                        <strong>Sync Real-Time:</strong>
                        <?= $rtdbReady ? 'Firebase Realtime Database attivo' : 'Modalità locale PHP (configura Firebase sotto per sync istantaneo Mac/Windows)' ?>
                    </span>
                </div>
                <div class="status-pill <?= $storageReady ? 'is-ok' : 'is-info' ?>">
                    <span><?= $storageReady ? '☁️' : '💾' ?></span>
                    <span>
                        <strong>Archivio Media:</strong>
                        <?= $storageReady ? 'Firebase Storage' : 'Server PHP Locale (cartella uploads/)' ?>
                    </span>
                </div>
            </div>

            <!-- SEZIONE 1: CREDENZIALI CLOUD -->
            <section class="card" aria-labelledby="cloud-heading">
                <h2 id="cloud-heading">☁️ 1. Credenziali Cloud (Firebase &amp; Archiviazione Media)</h2>
                <p class="muted">
                    Queste chiavi vengono salvate solo in <code>config/settings.json</code> (protetto da <code>.htaccess</code>)
                    e inviate al browser delle bambine solo dopo che hanno inserito il loro PIN.
                </p>

                <form method="POST" action="admin.php" class="stack-form" id="cloud-form">
                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                    <input type="hidden" name="form_action" value="save_cloud">

                    <div class="field">
                        <label for="project-title">Nome del Progetto Video</label>
                        <input type="text" id="project-title" name="project_title" value="<?= h($config['projectTitle'] ?? 'Il Nostro Film') ?>" maxlength="60" required>
                    </div>

                    <fieldset class="radio-fieldset">
                        <legend>Dove salvare i Video e le Foto caricati?</legend>
                        <label class="radio-card">
                            <input type="radio" name="storage_mode" value="firebase_storage" <?= ($config['storageMode'] ?? '') === 'firebase_storage' ? 'checked' : '' ?>>
                            <span>
                                <strong>Firebase Storage (Cloud — Consigliato)</strong>
                                <small>Caricamento diretto da smartphone/PC su cloud Google, zero limiti di spazio sull'hosting PHP, streaming fluido senza errori CORS.</small>
                            </span>
                        </label>
                        <label class="radio-card">
                            <input type="radio" name="storage_mode" value="local_php" <?= ($config['storageMode'] ?? 'local_php') === 'local_php' ? 'checked' : '' ?>>
                            <span>
                                <strong>Server PHP Locale (cartella <code>uploads/</code>)</strong>
                                <small>Salva video e foto direttamente sul tuo server condiviso PHP. Funziona subito a costo zero (nessuna carta richiesta su Firebase).</small>
                            </span>
                        </label>
                    </fieldset>

                    <div class="paste-helper">
                        <label for="fb-paste">⚡ Incolla veloce da Firebase Console (opzionale)</label>
                        <textarea id="fb-paste" rows="3" placeholder="Incolla qui il blocco const firebaseConfig = { apiKey: &quot;...&quot;, databaseURL: &quot;...&quot;, ... }; e clicca Compila Campi"></textarea>
                        <button type="button" id="btn-parse-fb" class="btn btn-secondary">✨ Compila automaticamente i campi sotto</button>
                        <span id="parse-status" class="hint" role="status" aria-live="polite"></span>
                    </div>

                    <div class="grid-2">
                        <div class="field">
                            <label for="fb_apiKey">Firebase API Key (<code>apiKey</code>)</label>
                            <input type="text" id="fb_apiKey" name="fb_apiKey" value="<?= h($config['firebase']['apiKey'] ?? '') ?>" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                        <div class="field">
                            <label for="fb_authDomain">Auth Domain (<code>authDomain</code>)</label>
                            <input type="text" id="fb_authDomain" name="fb_authDomain" value="<?= h($config['firebase']['authDomain'] ?? '') ?>" placeholder="tuo-progetto.firebaseapp.com" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                        <div class="field">
                            <label for="fb_databaseURL">Realtime Database URL (<code>databaseURL</code>)</label>
                            <input type="url" id="fb_databaseURL" name="fb_databaseURL" value="<?= h($config['firebase']['databaseURL'] ?? '') ?>" placeholder="https://tuo-progetto-default-rtdb.europe-west1.firebasedatabase.app" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                        <div class="field">
                            <label for="fb_projectId">Project ID (<code>projectId</code>)</label>
                            <input type="text" id="fb_projectId" name="fb_projectId" value="<?= h($config['firebase']['projectId'] ?? '') ?>" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                        <div class="field">
                            <label for="fb_storageBucket">Storage Bucket (<code>storageBucket</code>)</label>
                            <input type="text" id="fb_storageBucket" name="fb_storageBucket" value="<?= h($config['firebase']['storageBucket'] ?? '') ?>" placeholder="tuo-progetto.firebasestorage.app" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                        <div class="field">
                            <label for="fb_appId">App ID (<code>appId</code>)</label>
                            <input type="text" id="fb_appId" name="fb_appId" value="<?= h($config['firebase']['appId'] ?? '') ?>" autocorrect="off" autocapitalize="none" spellcheck="false">
                        </div>
                    </div>

                    <input type="hidden" id="fb_messagingSenderId" name="fb_messagingSenderId" value="<?= h($config['firebase']['messagingSenderId'] ?? '') ?>">

                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary">💾 Salva Credenziali Cloud</button>
                    </div>
                </form>
            </section>

            <!-- SEZIONE 2: PROFILI DELLE 2 BAMBINE -->
            <section class="card" aria-labelledby="kids-heading">
                <h2 id="kids-heading">👧👧 2. Profili delle 2 Bambine</h2>
                <p class="muted">
                    Personalizza nome, emoji, colore sulla timeline e PIN di accesso (4–6 cifre).
                    Al primo avvio i PIN predefiniti sono <strong>1234</strong> (profilo 1) e <strong>5678</strong> (profilo 2): cambiali pure qui!
                </p>

                <form method="POST" action="admin.php" class="stack-form">
                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                    <input type="hidden" name="form_action" value="save_kids">

                    <div class="grid-2">
                        <?php foreach ($config['kids'] as $idx => $kid): ?>
                            <fieldset class="kid-admin-card" style="--kid-color: <?= h($kid['color']) ?>">
                                <legend>Profilo <?= $idx + 1 ?> (<?= h($kid['id']) ?>)</legend>

                                <div class="field">
                                    <label for="kid-name-<?= $idx ?>">Nome</label>
                                    <input type="text" id="kid-name-<?= $idx ?>" name="kid_name[<?= $idx ?>]" value="<?= h($kid['name']) ?>" maxlength="24" required>
                                </div>

                                <div class="field">
                                    <label for="kid-avatar-<?= $idx ?>">Avatar Emoji</label>
                                    <input type="text" id="kid-avatar-<?= $idx ?>" name="kid_avatar[<?= $idx ?>]" value="<?= h($kid['avatar']) ?>" maxlength="8" required>
                                    <div class="emoji-bar" role="group" aria-label="Scegli emoji rapida">
                                        <?php foreach ($avatarPresets as $emo): ?>
                                            <button type="button" class="emoji-btn" data-target="kid-avatar-<?= $idx ?>" data-emoji="<?= h($emo) ?>"><?= h($emo) ?></button>
                                        <?php endforeach; ?>
                                    </div>
                                </div>

                                <div class="field">
                                    <label for="kid-color-<?= $idx ?>">Colore distintivo sulla Timeline</label>
                                    <div class="color-row">
                                        <input type="color" id="kid-color-<?= $idx ?>" name="kid_color[<?= $idx ?>]" value="<?= h($kid['color']) ?>">
                                        <span class="hint">Usato per evidenziare le sue clip in tempo reale</span>
                                    </div>
                                </div>

                                <div class="field">
                                    <label for="kid-pin-<?= $idx ?>">Nuovo PIN (lascia vuoto per mantenere l'attuale)</label>
                                    <input type="text" id="kid-pin-<?= $idx ?>" name="kid_pin[<?= $idx ?>]" inputmode="numeric" pattern="\d{4,6}" placeholder="Es. 1234" autocomplete="off">
                                    <span class="hint">Solo numeri, 4–6 cifre. Il PIN è salvato cifrato (hash).</span>
                                </div>
                            </fieldset>
                        <?php endforeach; ?>
                    </div>

                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary">💾 Salva Profili Bambine</button>
                    </div>
                </form>
            </section>

            <!-- SEZIONE 3: QR CODE UPLOAD MOBILE & CAMBIO PASSWORD -->
            <div class="grid-2">
                <section class="card" aria-labelledby="qr-heading">
                    <h2 id="qr-heading">📱 3. QR Code per Upload da Cellulare</h2>
                    <p class="muted">
                        Le bambine possono inquadrare questo QR Code con la fotocamera dello smartphone per aprire subito la pagina di caricamento video e foto.
                    </p>
                    <div class="qr-box">
                        <div id="admin-qrcode" data-url="<?= h($uploadUrl) ?>"></div>
                    </div>
                    <div class="field">
                        <label for="upload-url-copy">Link diretto pagina Upload Mobile</label>
                        <div class="copy-row">
                            <input type="text" id="upload-url-copy" value="<?= h($uploadUrl) ?>" readonly>
                            <button type="button" class="btn btn-secondary" id="btn-copy-url">📋 Copia</button>
                        </div>
                    </div>
                </section>

                <section class="card" aria-labelledby="sec-heading">
                    <h2 id="sec-heading">🛡️ 4. Cambia Password Amministratore</h2>
                    <form method="POST" action="admin.php" class="stack-form">
                        <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                        <input type="hidden" name="form_action" value="change_admin_password">

                        <div class="field">
                            <label for="cur-pass">Password Attuale</label>
                            <input type="password" id="cur-pass" name="current_password" autocomplete="current-password" required>
                        </div>
                        <div class="field">
                            <label for="new-pass">Nuova Password</label>
                            <input type="password" id="new-pass" name="new_password" autocomplete="new-password" minlength="6" required>
                        </div>
                        <div class="field">
                            <label for="new-pass2">Conferma Nuova Password</label>
                            <input type="password" id="new-pass2" name="new_password_confirm" autocomplete="new-password" minlength="6" required>
                        </div>
                        <button type="submit" class="btn btn-secondary">Aggiorna Password</button>
                    </form>
                </section>
            </div>
        <?php endif; ?>
    </main>

    <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
    <script>
        // Toggle mostra/nascondi password
        document.querySelectorAll('.toggle-pass').forEach((btn) => {
            btn.addEventListener('click', () => {
                const input = document.getElementById(btn.dataset.target);
                if (!input) return;
                const showing = input.type === 'text';
                input.type = showing ? 'password' : 'text';
                btn.setAttribute('aria-pressed', String(!showing));
                btn.textContent = showing ? '👁️' : '🙈';
            });
        });

        // Emoji presets
        document.querySelectorAll('.emoji-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = document.getElementById(btn.dataset.target);
                if (target) target.value = btn.dataset.emoji;
            });
        });

        // Parser intelligente per snippet firebaseConfig
        const parseBtn = document.getElementById('btn-parse-fb');
        if (parseBtn) {
            parseBtn.addEventListener('click', () => {
                const raw = document.getElementById('fb-paste').value;
                const status = document.getElementById('parse-status');
                const keys = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
                let found = 0;
                for (const key of keys) {
                    const re = new RegExp(key + '\\s*:\\s*["\']([^"\']+)["\']');
                    const m = raw.match(re);
                    if (m && m[1]) {
                        const el = document.getElementById('fb_' + key);
                        if (el) {
                            el.value = m[1].trim();
                            found++;
                        }
                    }
                }
                status.textContent = found > 0
                    ? `Trovati e compilati ${found} campi! Ora clicca "Salva Credenziali Cloud".`
                    : 'Nessun campo riconosciuto. Incolla il blocco firebaseConfig da Firebase Console.';
            });
        }

        // Genera QR Code pagina Upload
        const qrEl = document.getElementById('admin-qrcode');
        if (qrEl && typeof QRCode !== 'undefined') {
            new QRCode(qrEl, {
                text: qrEl.dataset.url,
                width: 180,
                height: 180,
                colorDark: '#1e1b4b',
                colorLight: '#ffffff',
                correctLevel: QRCode.CorrectLevel.M
            });
        }

        // Copia URL Upload
        const copyBtn = document.getElementById('btn-copy-url');
        if (copyBtn) {
            copyBtn.addEventListener('click', async () => {
                const inp = document.getElementById('upload-url-copy');
                try {
                    await navigator.clipboard.writeText(inp.value);
                    copyBtn.textContent = '✅ Copiato!';
                    setTimeout(() => { copyBtn.textContent = '📋 Copia'; }, 2000);
                } catch {
                    inp.select();
                    document.execCommand('copy');
                }
            });
        }
    </script>
</body>
</html>
