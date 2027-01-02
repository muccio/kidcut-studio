<?php
/**
 * KidCut Studio - API JSON Backend (PHP)
 *
 * Gestisce:
 * - Lista profili pubblici per il login bambine (senza PIN né chiavi cloud)
 * - Autenticazione bambine tramite PIN (restituisce le credenziali Firebase solo dopo il login)
 * - Upload file media su server PHP (quando storageMode = 'local_php')
 * - Sincronizzazione stato locale di fallback (quando Firebase RTDB non è ancora configurato)
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/config.php';

start_secure_session();
$config = load_config();
$action = (string)($_GET['action'] ?? $_POST['action'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

/**
 * Helper: legge il body JSON della richiesta POST.
 */
function read_json_body(): array {
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw ?: '', true);
    return is_array($decoded) ? $decoded : [];
}

/**
 * Helper: restituisce il payload sessione per una bambina autenticata.
 */
function build_session_payload(array $config, array $kid): array {
    $rtdbConfigured = is_firebase_rtdb_configured($config);
    $storageActive = is_firebase_storage_active($config);

    return [
        'authenticated' => true,
        'projectTitle' => $config['projectTitle'] ?? 'Il Nostro Film',
        'user' => [
            'id' => $kid['id'],
            'name' => $kid['name'],
            'avatar' => $kid['avatar'],
            'color' => $kid['color'],
        ],
        'allUsers' => get_public_kid_profiles($config),
        'syncMode' => $rtdbConfigured ? 'firebase' : 'local_poll',
        'storageMode' => $storageActive ? 'firebase_storage' : 'local_php',
        'firebaseConfig' => $rtdbConfigured ? $config['firebase'] : null,
        'uploadUrl' => get_upload_page_url(),
        'csrfToken' => get_csrf_token(),
    ];
}

/**
 * Helper: richiede che una bambina sia autenticata.
 */
function require_kid_auth(array $config): array {
    $kidId = $_SESSION['kid_id'] ?? null;
    if (!is_string($kidId) || $kidId === '') {
        send_json(['error' => 'Accesso richiesto. Effettua il login con il tuo PIN.'], 401);
    }
    $kid = find_kid_by_id($config, $kidId);
    if (!$kid) {
        unset($_SESSION['kid_id']);
        send_json(['error' => 'Profilo non trovato. Effettua nuovamente il login.'], 401);
    }
    return $kid;
}

switch ($action) {
    case 'public_profiles':
        send_json([
            'projectTitle' => $config['projectTitle'] ?? 'Il Nostro Film',
            'profiles' => get_public_kid_profiles($config),
            'adminConfigured' => !empty($config['adminPasswordHash']),
            'uploadUrl' => get_upload_page_url(),
        ]);
        break;

    case 'session':
        $kidId = $_SESSION['kid_id'] ?? null;
        if (is_string($kidId) && $kidId !== '') {
            $kid = find_kid_by_id($config, $kidId);
            if ($kid) {
                send_json(build_session_payload($config, $kid));
            }
        }
        send_json([
            'authenticated' => false,
            'projectTitle' => $config['projectTitle'] ?? 'Il Nostro Film',
            'profiles' => get_public_kid_profiles($config),
        ]);
        break;

    case 'kid_login':
        if ($method !== 'POST') {
            send_json(['error' => 'Metodo non consentito.'], 405);
        }
        $body = read_json_body();
        $profileId = trim((string)($body['profileId'] ?? ''));
        $pin = trim((string)($body['pin'] ?? ''));

        $kid = find_kid_by_id($config, $profileId);
        if (!$kid || !password_verify($pin, (string)($kid['pinHash'] ?? ''))) {
            // Piccolo ritardo anti brute-force
            usleep(250000);
            send_json(['error' => 'PIN non corretto! Riprova.'], 403);
        }

        session_regenerate_id(true);
        $_SESSION['kid_id'] = $kid['id'];
        send_json(build_session_payload($config, $kid));
        break;

    case 'kid_logout':
        if ($method !== 'POST') {
            send_json(['error' => 'Metodo non consentito.'], 405);
        }
        unset($_SESSION['kid_id']);
        send_json(['ok' => true]);
        break;

    case 'upload_local':
        if ($method !== 'POST') {
            send_json(['error' => 'Metodo non consentito.'], 405);
        }
        $kid = require_kid_auth($config);

        if (empty($_FILES['file']) || !is_uploaded_file($_FILES['file']['tmp_name'])) {
            send_json(['error' => 'Nessun file ricevuto o file troppo grande per il server.'], 400);
        }

        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK) {
            send_json(['error' => 'Errore durante il caricamento del file (codice ' . (int)$file['error'] . ').'], 400);
        }

        $maxBytes = 100 * 1024 * 1024; // 100 MB
        if (($file['size'] ?? 0) > $maxBytes) {
            send_json(['error' => 'File troppo grande (massimo 100 MB).'], 413);
        }

        $origName = (string)($file['name'] ?? 'file');
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));

        $allowedVideo = ['mp4', 'mov', 'webm', 'm4v'];
        $allowedImage = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
        $allowedAudio = ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'weba', 'opus'];
        $requestedType = (string)($_POST['mediaType'] ?? '');

        $mediaType = null;
        if ($requestedType === 'audio' && in_array($ext, array_merge($allowedAudio, ['webm', 'mp4']), true)) {
            $mediaType = 'audio';
        } elseif (in_array($ext, $allowedAudio, true)) {
            $mediaType = 'audio';
        } elseif (in_array($ext, $allowedVideo, true)) {
            $mediaType = 'video';
        } elseif (in_array($ext, $allowedImage, true)) {
            $mediaType = 'image';
        } else {
            send_json(['error' => 'Formato file non supportato. Usa MP4, MOV, WebM, JPG, PNG, WebP, MP3, M4A o WAV.'], 415);
        }

        // Verifica MIME reale tramite finfo
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $detectedMime = (string)$finfo->file($file['tmp_name']);
        $mimePrefix = explode('/', $detectedMime)[0] ?? '';
        $validMime = ($mediaType === 'video' && ($mimePrefix === 'video' || $detectedMime === 'application/octet-stream'))
            || ($mediaType === 'image' && $mimePrefix === 'image')
            || ($mediaType === 'audio' && ($mimePrefix === 'audio' || $detectedMime === 'video/mp4' || $detectedMime === 'video/webm' || $detectedMime === 'application/octet-stream'));

        if (!$validMime) {
            send_json(['error' => 'Il contenuto del file non corrisponde a un file multimediale valido (' . $detectedMime . ').'], 415);
        }

        if (!is_dir(UPLOADS_DIR)) {
            mkdir(UPLOADS_DIR, 0755, true);
        }

        $safeSlug = preg_replace('/[^a-zA-Z0-9_-]/', '_', pathinfo($origName, PATHINFO_FILENAME));
        $safeSlug = substr((string)$safeSlug, 0, 32) ?: 'media';
        $uniqueName = date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '_' . $safeSlug . '.' . $ext;
        $destPath = UPLOADS_DIR . '/' . $uniqueName;

        if (!move_uploaded_file($file['tmp_name'], $destPath)) {
            send_json(['error' => 'Impossibile salvare il file sul server. Controlla i permessi della cartella uploads/.'], 500);
        }

        // Salva eventuale thumbnail inviata dal client (opzionale, data URL JPEG)
        $thumbUrl = null;
        if (!empty($_POST['thumbnail']) && is_string($_POST['thumbnail'])) {
            if (preg_match('/^data:image\/(jpeg|png|webp);base64,(.+)$/', $_POST['thumbnail'], $m)) {
                $thumbBytes = base64_decode($m[2], true);
                if ($thumbBytes !== false && strlen($thumbBytes) < 350000) {
                    $thumbExt = $m[1] === 'jpeg' ? 'jpg' : $m[1];
                    $thumbFile = pathinfo($uniqueName, PATHINFO_FILENAME) . '_thumb.' . $thumbExt;
                    if (file_put_contents(UPLOADS_DIR . '/' . $thumbFile, $thumbBytes) !== false) {
                        $thumbUrl = 'uploads/' . $thumbFile;
                    }
                }
            }
        }

        send_json([
            'ok' => true,
            'url' => 'uploads/' . $uniqueName,
            'thumbnailUrl' => $thumbUrl,
            'type' => $mediaType,
            'name' => $origName,
            'uploadedBy' => $kid['id'],
        ]);
        break;

    case 'local_state':
        $kid = require_kid_auth($config);

        if ($method === 'GET') {
            $state = load_local_project_state();
            send_json($state);
        }

        if ($method === 'POST') {
            $body = read_json_body();
            $op = (string)($body['op'] ?? '');
            $state = load_local_project_state();

            if (!isset($state['media']) || !is_array($state['media'])) {
                $state['media'] = [];
            }
            if (!isset($state['timeline']['tracks']) || !is_array($state['timeline']['tracks'])) {
                $state['timeline'] = ['tracks' => ['titles' => [], 'visual' => [], 'audio' => []]];
            }
            if (!isset($state['presence']) || !is_array($state['presence'])) {
                $state['presence'] = [];
            }

            switch ($op) {
                case 'add_media':
                    $item = $body['item'] ?? null;
                    if (is_array($item) && !empty($item['id'])) {
                        $state['media'][$item['id']] = $item;
                    }
                    break;

                case 'delete_media':
                    $id = (string)($body['id'] ?? '');
                    if ($id !== '' && isset($state['media'][$id])) {
                        unset($state['media'][$id]);
                    }
                    break;

                case 'upsert_clip':
                    $track = (string)($body['track'] ?? '');
                    $clip = $body['clip'] ?? null;
                    if (in_array($track, ['titles', 'visual', 'audio'], true) && is_array($clip) && !empty($clip['id'])) {
                        $state['timeline']['tracks'][$track][$clip['id']] = $clip;
                    }
                    break;

                case 'delete_clip':
                    $track = (string)($body['track'] ?? '');
                    $clipId = (string)($body['clipId'] ?? '');
                    if (in_array($track, ['titles', 'visual', 'audio'], true) && $clipId !== '') {
                        unset($state['timeline']['tracks'][$track][$clipId]);
                    }
                    break;

                case 'presence':
                    $presence = $body['presence'] ?? [];
                    if (is_array($presence)) {
                        $state['presence'][$kid['id']] = array_merge($presence, [
                            'userId' => $kid['id'],
                            'name' => $kid['name'],
                            'avatar' => $kid['avatar'],
                            'color' => $kid['color'],
                            'online' => true,
                            'lastSeen' => (int)(microtime(true) * 1000),
                        ]);
                    }
                    break;

                default:
                    send_json(['error' => 'Operazione non riconosciuta.'], 400);
            }

            save_local_project_state($state);
            send_json(['ok' => true, 'updatedAt' => $state['updatedAt']]);
        }

        send_json(['error' => 'Metodo non consentito.'], 405);
        break;

    default:
        send_json(['error' => 'Azione non valida.'], 400);
}
