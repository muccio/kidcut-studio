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

        // 7. Elimina un singolo file da uploads/
        elseif ($formAction === 'delete_server_file' && $isAdmin) {
            $fileName = basename((string)($_POST['file_name'] ?? ''));
            if ($fileName === '' || $fileName === '.htaccess' || str_contains($fileName, '..')) {
                $message = 'Nome file non valido.';
                $messageType = 'error';
            } else {
                $targetPath = UPLOADS_DIR . '/' . $fileName;
                if (is_file($targetPath)) {
                    @unlink($targetPath);
                    // Rimuovi eventuale thumbnail associata
                    $baseNoExt = pathinfo($fileName, PATHINFO_FILENAME);
                    foreach (['jpg', 'png', 'webp'] as $tExt) {
                        $thumbPath = UPLOADS_DIR . '/' . $baseNoExt . '_thumb.' . $tExt;
                        if (is_file($thumbPath)) {
                            @unlink($thumbPath);
                        }
                    }

                    // Pulisci eventuali riferimenti in data/project_state.json
                    $relUrl = 'uploads/' . $fileName;
                    $localState = load_local_project_state();
                    $removedMediaIds = [];
                    if (!empty($localState['media']) && is_array($localState['media'])) {
                        foreach ($localState['media'] as $mId => $mItem) {
                            if (($mItem['url'] ?? '') === $relUrl) {
                                unset($localState['media'][$mId]);
                                $removedMediaIds[] = $mId;
                            }
                        }
                    }
                    if (!empty($removedMediaIds) && !empty($localState['timeline']['tracks'])) {
                        foreach (['titles', 'visual', 'audio'] as $tr) {
                            if (!empty($localState['timeline']['tracks'][$tr]) && is_array($localState['timeline']['tracks'][$tr])) {
                                foreach ($localState['timeline']['tracks'][$tr] as $cId => $cItem) {
                                    if (in_array($cItem['mediaId'] ?? '', $removedMediaIds, true)) {
                                        unset($localState['timeline']['tracks'][$tr][$cId]);
                                    }
                                }
                            }
                        }
                    }
                    save_local_project_state($localState);

                    $message = 'File "' . $fileName . '" eliminato dal server.';
                    $messageType = 'success';
                } else {
                    $message = 'File non trovato sul server.';
                    $messageType = 'error';
                }
            }
        }

        // 8. Scarica Backup Completo (.zip) in locale
        elseif ($formAction === 'download_backup' && $isAdmin) {
            $firebaseSnapshotRaw = (string)($_POST['firebase_snapshot'] ?? '');
            $stamp = date('Ymd_His');
            $safeProject = preg_replace('/[^a-zA-Z0-9_-]/', '_', (string)($config['projectTitle'] ?? 'kidcut')) ?: 'kidcut';

            $projectInfo = [
                'exportedAt' => date('c'),
                'projectTitle' => $config['projectTitle'] ?? 'Il Nostro Film',
                'storageMode' => $config['storageMode'] ?? 'local_php',
                'firebaseConfigured' => is_firebase_rtdb_configured($config),
                'kids' => get_public_kid_profiles($config),
            ];

            if (class_exists('ZipArchive')) {
                $tmpZip = tempnam(sys_get_temp_dir(), 'kidcut_bkp_');
                $zip = new ZipArchive();
                if ($tmpZip !== false && $zip->open($tmpZip, ZipArchive::OVERWRITE) === true) {
                    $zip->addFromString('project_info.json', json_encode($projectInfo, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));

                    if ($firebaseSnapshotRaw !== '') {
                        $fbDecoded = json_decode($firebaseSnapshotRaw, true);
                        if (is_array($fbDecoded)) {
                            $zip->addFromString('firebase_state.json', json_encode($fbDecoded, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                            // Crea anche un elenco leggibile di eventuali link cloud
                            if (!empty($fbDecoded['media']) && is_array($fbDecoded['media'])) {
                                $lines = ["Elenco file media nel progetto ({$projectInfo['projectTitle']}):", str_repeat('-', 60)];
                                foreach ($fbDecoded['media'] as $m) {
                                    $lines[] = sprintf('[%s] %s -> %s', strtoupper((string)($m['type'] ?? 'media')), (string)($m['name'] ?? ''), (string)($m['url'] ?? ''));
                                }
                                $zip->addFromString('manifest_media_urls.txt', implode("\n", $lines) . "\n");
                            }
                        }
                    }

                    if (is_file(LOCAL_STATE_FILE)) {
                        $zip->addFile(LOCAL_STATE_FILE, 'data/project_state.json');
                    }

                    if (is_dir(UPLOADS_DIR)) {
                        $items = scandir(UPLOADS_DIR) ?: [];
                        foreach ($items as $item) {
                            if ($item === '.' || $item === '..' || $item === '.htaccess') continue;
                            $full = UPLOADS_DIR . '/' . $item;
                            if (is_file($full)) {
                                $zip->addFile($full, 'uploads/' . $item);
                            }
                        }
                    }

                    $zip->close();
                    $zipName = 'kidcut_backup_' . $safeProject . '_' . $stamp . '.zip';
                    header('Content-Type: application/zip');
                    header('Content-Disposition: attachment; filename="' . $zipName . '"');
                    header('Content-Length: ' . filesize($tmpZip));
                    header('Cache-Control: no-store');
                    readfile($tmpZip);
                    @unlink($tmpZip);
                    exit;
                }
            }

            // Fallback JSON se ZipArchive non è attivo sull'hosting
            $bundle = [
                'projectInfo' => $projectInfo,
                'localState' => load_local_project_state(),
                'firebaseState' => json_decode($firebaseSnapshotRaw ?: 'null', true),
            ];
            header('Content-Type: application/json; charset=utf-8');
            header('Content-Disposition: attachment; filename="kidcut_backup_' . $safeProject . '_' . $stamp . '.json"');
            echo json_encode($bundle, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }

        // 9. Azzera Progetto e Riparti da Vuoto (mantiene password, Firebase e profili bambine)
        elseif ($formAction === 'reset_project' && $isAdmin) {
            if (($_POST['confirm_reset'] ?? '') !== '1') {
                $message = 'Devi spuntare la casella di conferma prima di azzerare il progetto.';
                $messageType = 'error';
            } else {
                $deletedCount = 0;
                if (is_dir(UPLOADS_DIR)) {
                    $items = scandir(UPLOADS_DIR) ?: [];
                    foreach ($items as $item) {
                        if ($item === '.' || $item === '..' || $item === '.htaccess') continue;
                        $full = UPLOADS_DIR . '/' . $item;
                        if (is_file($full) && @unlink($full)) {
                            $deletedCount++;
                        }
                    }
                }
                $emptyState = json_decode(json_encode(get_default_project_state()), true);
                save_local_project_state($emptyState);

                $message = "Progetto azzerato! Rimossi {$deletedCount} file dal server e svuotata la timeline. Password, Firebase e profili delle bambine sono rimasti intatti.";
                $messageType = 'success';
            }
        }
    }
}

/**
 * Elenca i file multimediali presenti nella cartella uploads/ del server PHP.
 */
function list_server_upload_files(): array {
    $files = [];
    if (!is_dir(UPLOADS_DIR)) return $files;
    $items = scandir(UPLOADS_DIR) ?: [];
    foreach ($items as $item) {
        if ($item === '.' || $item === '..' || $item === '.htaccess') continue;
        // Nasconde le thumbnail auto-generate dalla lista principale
        if (preg_match('/_thumb\.(jpg|png|webp)$/i', $item)) continue;
        $full = UPLOADS_DIR . '/' . $item;
        if (!is_file($full)) continue;
        $ext = strtolower(pathinfo($item, PATHINFO_EXTENSION));
        $type = 'file';
        if ($ext === 'webm' && preg_match('/(voce|doppiaggio|audio)/i', $item)) $type = 'audio';
        elseif (in_array($ext, ['mp4', 'mov', 'webm', 'm4v'], true)) $type = 'video';
        elseif (in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'], true)) $type = 'image';
        elseif (in_array($ext, ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'weba', 'opus'], true)) $type = 'audio';

        $files[] = [
            'name' => $item,
            'url' => 'uploads/' . $item,
            'size' => (int)filesize($full),
            'mtime' => (int)filemtime($full),
            'type' => $type,
        ];
    }
    usort($files, fn($a, $b) => $b['mtime'] <=> $a['mtime']);
    return $files;
}

function format_bytes(int $bytes): string {
    if ($bytes >= 1048576) return number_format($bytes / 1048576, 1) . ' MB';
    if ($bytes >= 1024) return number_format($bytes / 1024, 1) . ' KB';
    return $bytes . ' B';
}

$rtdbReady = is_firebase_rtdb_configured($config);
$storageReady = is_firebase_storage_active($config);
$uploadUrl = get_upload_page_url();
$avatarPresets = ['🦄', '🦋', '🐼', '🦊', '🐱', '🐰', '🌟', '🎨', '🎬', '🌈', '🍓', '🚀'];
$serverFiles = $isAdmin ? list_server_upload_files() : [];
$serverTotalBytes = array_sum(array_column($serverFiles, 'size'));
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

            <!-- SEZIONE 5: GESTIONE FILE DEL PROGETTO -->
            <section class="card" aria-labelledby="files-heading">
                <div class="card-head-row">
                    <div>
                        <h2 id="files-heading">📂 5. File del Progetto &amp; Libreria Media</h2>
                        <p class="muted" style="margin-bottom:0">Visualizza, scarica o elimina i file caricati dalle bambine (sia su Firebase che nella cartella <code>uploads/</code> del server).</p>
                    </div>
                    <span class="badge"><?= count($serverFiles) ?> file sul server (<?= h(format_bytes($serverTotalBytes)) ?>)</span>
                </div>

                <?php if ($rtdbReady): ?>
                    <div class="admin-subblock">
                        <div class="card-head-row">
                            <h3>☁️ Libreria Media e Timeline su Firebase</h3>
                            <span id="fb-admin-stats" class="hint">Caricamento da Firebase...</span>
                        </div>
                        <div id="fb-media-table-wrap" class="table-scroll">
                            <p class="muted">Connessione a Firebase Realtime Database in corso...</p>
                        </div>
                    </div>
                <?php endif; ?>

                <div class="admin-subblock">
                    <h3>💾 File Fisici sul Server PHP (<code>uploads/</code>)</h3>
                    <?php if (empty($serverFiles)): ?>
                        <p class="muted">Nessun file salvato nella cartella <code>uploads/</code> del server.</p>
                    <?php else: ?>
                        <div class="table-scroll">
                            <table class="admin-table">
                                <thead>
                                    <tr>
                                        <th>Tipo</th>
                                        <th>Nome File</th>
                                        <th>Dimensione</th>
                                        <th>Data</th>
                                        <th>Azioni</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <?php foreach ($serverFiles as $sf): ?>
                                        <tr>
                                            <td>
                                                <span class="type-pill pill-<?= h($sf['type']) ?>">
                                                    <?= $sf['type'] === 'video' ? 'Video' : ($sf['type'] === 'image' ? 'Foto' : ($sf['type'] === 'audio' ? 'Audio' : 'File')) ?>
                                                </span>
                                            </td>
                                            <td class="file-name-cell"><?= h($sf['name']) ?></td>
                                            <td><?= h(format_bytes($sf['size'])) ?></td>
                                            <td><?= h(date('d/m/Y H:i', $sf['mtime'])) ?></td>
                                            <td class="table-actions">
                                                <a href="<?= h($sf['url']) ?>" download class="btn btn-sm btn-secondary">⬇️ Scarica</a>
                                                <form method="POST" action="admin.php" class="inline-form" onsubmit="return confirm('Eliminare definitivamente questo file dal server?');">
                                                    <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                                                    <input type="hidden" name="form_action" value="delete_server_file">
                                                    <input type="hidden" name="file_name" value="<?= h($sf['name']) ?>">
                                                    <button type="submit" class="btn btn-sm btn-danger-outline">🗑️ Elimina</button>
                                                </form>
                                            </td>
                                        </tr>
                                    <?php endforeach; ?>
                                </tbody>
                            </table>
                        </div>
                    <?php endif; ?>
                </div>
            </section>

            <!-- SEZIONE 6: BACKUP COMPLETO IN LOCALE & AZZERA PROGETTO -->
            <div class="grid-2">
                <section class="card" aria-labelledby="backup-heading">
                    <h2 id="backup-heading">📦 6. Backup Completo in Locale</h2>
                    <p class="muted">
                        Scarica un archivio <strong><code>.zip</code> completo</strong> sul tuo computer contenente:
                        tutti i video/foto/audio in <code>uploads/</code>, lo stato della timeline (Firebase + locale) e l'elenco di eventuali link cloud.
                    </p>
                    <form method="POST" action="admin.php" id="backup-form" class="stack-form">
                        <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                        <input type="hidden" name="form_action" value="download_backup">
                        <input type="hidden" name="firebase_snapshot" id="backup-fb-snapshot" value="">
                        <button type="submit" id="btn-download-backup" class="btn btn-primary btn-lg">📦 Scarica Backup Completo (.zip)</button>
                        <span id="backup-status" class="hint" role="status" aria-live="polite"></span>
                    </form>
                </section>

                <section class="card danger-card" aria-labelledby="reset-heading">
                    <h2 id="reset-heading">🧹 7. Azzera Progetto e Riparti da Vuoto</h2>
                    <p class="muted">
                        Elimina tutti i file multimediali e svuota completamente la timeline (sia sul server PHP che su Firebase) per iniziare un nuovo film da zero.
                        <strong>Restano intatti:</strong> password genitore, credenziali Firebase e profili/PIN delle bambine.
                    </p>
                    <form method="POST" action="admin.php" id="reset-project-form" class="stack-form">
                        <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                        <input type="hidden" name="form_action" value="reset_project">

                        <label class="confirm-check">
                            <input type="checkbox" name="confirm_reset" id="confirm-reset-cb" value="1" required>
                            <span>Confermo di aver scaricato il backup e di voler azzerare tutti i file e la timeline.</span>
                        </label>

                        <button type="submit" id="btn-reset-project" class="btn btn-danger btn-lg">🧹 Azzera Tutto e Riparti da Vuoto</button>
                        <span id="reset-status" class="hint" role="status" aria-live="polite"></span>
                    </form>
                </section>
            </div>
        <?php endif; ?>
    </main>

    <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
    <?php if ($isAdmin && $rtdbReady): ?>
        <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
        <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js"></script>
        <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-storage-compat.js"></script>
    <?php endif; ?>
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

        <?php if ($isAdmin): ?>
        // Gestione live Firebase (Libreria Media, Snapshot per Backup ZIP, Reset completo)
        (function () {
            const fbConfig = <?= $rtdbReady ? json_encode($config['firebase'], JSON_UNESCAPED_SLASHES) : 'null' ?>;
            const storageActive = <?= $storageReady ? 'true' : 'false' ?>;
            const csrfToken = <?= json_encode($csrf) ?>;
            let db = null;
            let storage = null;
            let latestFbSnapshot = null;

            const statsEl = document.getElementById('fb-admin-stats');
            const tableWrap = document.getElementById('fb-media-table-wrap');
            const backupForm = document.getElementById('backup-form');
            const backupSnapshotInput = document.getElementById('backup-fb-snapshot');
            const backupStatus = document.getElementById('backup-status');
            const resetForm = document.getElementById('reset-project-form');
            const resetStatus = document.getElementById('reset-status');

            latestFbSnapshot = { media: {}, timeline: { tracks: { titles: {}, visual: {}, audio: {} } } };
            const baseDbUrl = fbConfig && fbConfig.databaseURL ? String(fbConfig.databaseURL).replace(/\/+$/, '') : '';

            async function loadViaRest() {
                if (!baseDbUrl) {
                    if (statsEl) statsEl.textContent = 'databaseURL mancante';
                    if (tableWrap) tableWrap.textContent = '⚠️ Inserisci il campo databaseURL nella Sezione 1 e salva.';
                    return;
                }
                try {
                    const [mRes, tRes] = await Promise.all([
                        fetch(`${baseDbUrl}/media.json`),
                        fetch(`${baseDbUrl}/timeline.json`),
                    ]);
                    if (!mRes.ok || !tRes.ok) {
                        const code = !mRes.ok ? mRes.status : tRes.status;
                        throw new Error(`HTTP ${code} — verifica databaseURL e le Regole di Firebase Realtime Database.`);
                    }
                    const [mData, tData] = await Promise.all([mRes.json(), tRes.json()]);
                    latestFbSnapshot.media = mData || {};
                    latestFbSnapshot.timeline = tData || { tracks: {} };
                    renderFirebaseMedia(latestFbSnapshot);
                } catch (err) {
                    if (statsEl) statsEl.textContent = 'Errore connessione Firebase';
                    if (tableWrap) tableWrap.textContent = '⚠️ Impossibile leggere Firebase: ' + (err && err.message ? err.message : String(err));
                }
            }

            async function fbRemovePath(path) {
                if (db) {
                    await db.ref(path).remove();
                    return;
                }
                if (baseDbUrl) {
                    const r = await fetch(`${baseDbUrl}/${path}.json`, { method: 'DELETE' });
                    if (!r.ok) throw new Error(`HTTP ${r.status}`);
                }
            }

            if (fbConfig) {
                // 1. Caricamento immediato via REST HTTPS (non resta mai bloccato!)
                loadViaRest();

                // 2. Aggiornamento live via SDK Firebase (se disponibile)
                if (typeof firebase !== 'undefined') {
                    try {
                        if (!firebase.apps.length) firebase.initializeApp(fbConfig);
                        db = firebase.database();
                        if (storageActive) storage = firebase.storage();

                        db.ref('media').on('value', (snap) => {
                            latestFbSnapshot.media = snap.val() || {};
                            renderFirebaseMedia(latestFbSnapshot);
                        }, () => {});

                        db.ref('timeline').on('value', (snap) => {
                            latestFbSnapshot.timeline = snap.val() || { tracks: {} };
                            renderFirebaseMedia(latestFbSnapshot);
                        }, () => {});
                    } catch (err) {
                        console.warn('Firebase SDK admin fallback to REST:', err);
                    }
                }
            }

            function renderFirebaseMedia(data) {
                if (!tableWrap || !statsEl) return;
                const mediaItems = Object.values(data.media || {}).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                const tracks = (data.timeline && data.timeline.tracks) || {};
                const nTitles = Object.keys(tracks.titles || {}).length;
                const nVisual = Object.keys(tracks.visual || {}).length;
                const nAudio = Object.keys(tracks.audio || {}).length;
                statsEl.textContent = `${mediaItems.length} file in libreria • Timeline: ${nVisual} video/foto, ${nAudio} audio, ${nTitles} titoli`;

                tableWrap.textContent = '';
                if (!mediaItems.length) {
                    const p = document.createElement('p');
                    p.className = 'muted';
                    p.textContent = 'La libreria Firebase è vuota.';
                    tableWrap.appendChild(p);
                    return;
                }

                const table = document.createElement('table');
                table.className = 'admin-table';
                table.innerHTML = '<thead><tr><th>Tipo</th><th>Nome</th><th>Caricato da</th><th>Durata</th><th>Azioni</th></tr></thead>';
                const tbody = document.createElement('tbody');

                mediaItems.forEach((item) => {
                    const tr = document.createElement('tr');

                    const tdType = document.createElement('td');
                    const pill = document.createElement('span');
                    pill.className = `type-pill pill-${item.type || 'video'}`;
                    pill.textContent = item.type === 'video' ? 'Video' : (item.type === 'image' ? 'Foto' : 'Audio');
                    tdType.appendChild(pill);

                    const tdName = document.createElement('td');
                    tdName.className = 'file-name-cell';
                    tdName.textContent = item.name || item.id;

                    const tdWho = document.createElement('td');
                    tdWho.textContent = item.uploadedByName || item.uploadedBy || '-';

                    const tdDur = document.createElement('td');
                    tdDur.textContent = item.duration ? `${Number(item.duration).toFixed(1)}s` : '-';

                    const tdAct = document.createElement('td');
                    tdAct.className = 'table-actions';

                    if (item.url) {
                        const a = document.createElement('a');
                        a.href = item.url;
                        a.target = '_blank';
                        a.rel = 'noopener';
                        a.className = 'btn btn-sm btn-secondary';
                        a.textContent = '⬇️ Apri';
                        tdAct.appendChild(a);
                    }

                    const btnDel = document.createElement('button');
                    btnDel.type = 'button';
                    btnDel.className = 'btn btn-sm btn-danger-outline';
                    btnDel.textContent = '🗑️ Elimina';
                    btnDel.addEventListener('click', async () => {
                        if (!confirm(`Eliminare "${item.name}" dalla libreria e dalla timeline?`)) return;
                        btnDel.disabled = true;
                        try {
                            await fbRemovePath(`media/${item.id}`);
                            for (const trName of ['visual', 'audio']) {
                                const clips = Object.values((tracks && tracks[trName]) || {});
                                for (const c of clips) {
                                    if (c && c.mediaId === item.id) {
                                        await fbRemovePath(`timeline/tracks/${trName}/${c.id}`);
                                    }
                                }
                            }
                            if (storage && item.url && item.url.includes('firebasestorage')) {
                                try { await storage.refFromURL(item.url).delete(); } catch { /* ignore */ }
                            }
                            if (item.url && item.url.startsWith('uploads/')) {
                                const fd = new FormData();
                                fd.append('csrf_token', csrfToken);
                                fd.append('form_action', 'delete_server_file');
                                fd.append('file_name', item.url.replace(/^uploads\//, ''));
                                await fetch('admin.php', { method: 'POST', body: fd });
                            }
                            await loadViaRest();
                        } catch (err) {
                            alert('Errore durante l\'eliminazione: ' + (err.message || err));
                            btnDel.disabled = false;
                        }
                    });
                    tdAct.appendChild(btnDel);

                    tr.append(tdType, tdName, tdWho, tdDur, tdAct);
                    tbody.appendChild(tr);
                });

                table.appendChild(tbody);
                tableWrap.appendChild(table);
            }

            // Allega lo snapshot Firebase al form Backup ZIP prima dell'invio
            if (backupForm) {
                backupForm.addEventListener('submit', () => {
                    if (latestFbSnapshot) {
                        backupSnapshotInput.value = JSON.stringify(latestFbSnapshot);
                    }
                    if (backupStatus) {
                        backupStatus.textContent = '📦 Generazione archivio ZIP in corso...';
                        setTimeout(() => { backupStatus.textContent = ''; }, 4000);
                    }
                });
            }

            // Reset completo: svuota prima Firebase (RTDB + Storage se attivo) e poi invia il reset al server PHP
            if (resetForm) {
                resetForm.addEventListener('submit', async (e) => {
                    const cb = document.getElementById('confirm-reset-cb');
                    if (!cb || !cb.checked) return;

                    if (!confirm('ATTENZIONE: vuoi davvero cancellare TUTTI i video, le foto, gli audio e la timeline per ripartire da zero?')) {
                        e.preventDefault();
                        return;
                    }

                    if (db || baseDbUrl) {
                        e.preventDefault();
                        const btn = document.getElementById('btn-reset-project');
                        if (btn) btn.disabled = true;
                        if (resetStatus) resetStatus.textContent = '🧹 Pulizia Firebase (libreria e timeline) in corso...';

                        try {
                            // Leggi lo stato più recente prima di eliminare ogni singolo nodo figlio
                            // (le Regole Firebase consentono .write sui nodi foglia: media/$id, timeline/tracks/$tr/$clipId, presence/$uid)
                            let curMedia = (latestFbSnapshot && latestFbSnapshot.media) || {};
                            let curTimeline = (latestFbSnapshot && latestFbSnapshot.timeline) || {};
                            let curPresence = {};

                            if (baseDbUrl) {
                                const [mR, tR, pR] = await Promise.all([
                                    fetch(`${baseDbUrl}/media.json`).then((r) => r.ok ? r.json() : null).catch(() => null),
                                    fetch(`${baseDbUrl}/timeline.json`).then((r) => r.ok ? r.json() : null).catch(() => null),
                                    fetch(`${baseDbUrl}/presence.json`).then((r) => r.ok ? r.json() : null).catch(() => null),
                                ]);
                                if (mR && typeof mR === 'object') curMedia = mR;
                                if (tR && typeof tR === 'object') curTimeline = tR;
                                if (pR && typeof pR === 'object') curPresence = pR;
                            }

                            if (storage && curMedia) {
                                for (const m of Object.values(curMedia)) {
                                    if (m && m.url && m.url.includes('firebasestorage')) {
                                        try { await storage.refFromURL(m.url).delete(); } catch { /* ignore */ }
                                    }
                                }
                            }

                            const deleteTasks = [];
                            Object.keys(curMedia || {}).forEach((mId) => {
                                deleteTasks.push(fbRemovePath(`media/${mId}`).catch(() => {}));
                            });

                            const tracks = (curTimeline && curTimeline.tracks) || {};
                            ['titles', 'visual', 'audio'].forEach((tr) => {
                                Object.keys(tracks[tr] || {}).forEach((cId) => {
                                    deleteTasks.push(fbRemovePath(`timeline/tracks/${tr}/${cId}`).catch(() => {}));
                                });
                            });

                            Object.keys(curPresence || {}).forEach((uId) => {
                                deleteTasks.push(fbRemovePath(`presence/${uId}`).catch(() => {}));
                            });

                            await Promise.all(deleteTasks);
                        } catch (err) {
                            console.warn('Pulizia Firebase parziale:', err);
                        }

                        if (resetStatus) resetStatus.textContent = '🧹 Pulizia file sul server PHP...';
                        resetForm.submit();
                    }
                });
            }
        })();
        <?php endif; ?>
    </script>
</body>
</html>
