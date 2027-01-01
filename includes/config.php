<?php
/**
 * KidCut Studio - Gestione Configurazione, Sessioni e Sicurezza
 *
 * Questo file gestisce la lettura/scrittura protetta di config/settings.json,
 * l'autenticazione Admin e Bambine, i token CSRF e lo stato locale di fallback.
 */

declare(strict_types=1);

define('APP_ROOT', dirname(__DIR__));
define('CONFIG_FILE', APP_ROOT . '/config/settings.json');
define('LOCAL_STATE_FILE', APP_ROOT . '/data/project_state.json');
define('UPLOADS_DIR', APP_ROOT . '/uploads');

/**
 * Avvia la sessione PHP con parametri sicuri.
 */
function start_secure_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443)
        || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

    session_set_cookie_params([
        'lifetime' => 86400 * 7, // 7 giorni
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/**
 * Restituisce la configurazione predefinita al primo avvio.
 */
function get_default_config(): array {
    return [
        'adminPasswordHash' => null, // Impostata al primo accesso su admin.php
        'projectTitle' => 'Il Nostro Film',
        'storageMode' => 'local_php', // 'firebase_storage' oppure 'local_php'
        'firebase' => [
            'apiKey' => '',
            'authDomain' => '',
            'databaseURL' => '',
            'projectId' => '',
            'storageBucket' => '',
            'messagingSenderId' => '',
            'appId' => '',
        ],
        'kids' => [
            [
                'id' => 'kid_1',
                'name' => 'Sofia',
                'avatar' => '🦄',
                'color' => '#ff4d94',
                'pinHash' => password_hash('1234', PASSWORD_DEFAULT),
            ],
            [
                'id' => 'kid_2',
                'name' => 'Giulia',
                'avatar' => '🦋',
                'color' => '#00b4d8',
                'pinHash' => password_hash('5678', PASSWORD_DEFAULT),
            ],
        ],
    ];
}

/**
 * Legge la configurazione da config/settings.json (creandola se non esiste).
 */
function load_config(): array {
    $dir = dirname(CONFIG_FILE);
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }

    if (!file_exists(CONFIG_FILE)) {
        $defaults = get_default_config();
        save_config($defaults);
        return $defaults;
    }

    $raw = file_get_contents(CONFIG_FILE);
    $decoded = json_decode($raw ?: '', true);
    if (!is_array($decoded)) {
        $defaults = get_default_config();
        save_config($defaults);
        return $defaults;
    }

    // Merge con eventuali chiavi mancanti
    $defaults = get_default_config();
    $merged = array_replace_recursive($defaults, $decoded);
    if (isset($decoded['kids']) && is_array($decoded['kids'])) {
        $merged['kids'] = $decoded['kids'];
    }
    return $merged;
}

/**
 * Salva la configurazione in modo atomico con file lock.
 */
function save_config(array $config): bool {
    $dir = dirname(CONFIG_FILE);
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    $json = json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }
    $written = file_put_contents(CONFIG_FILE, $json, LOCK_EX);
    if ($written !== false) {
        @chmod(CONFIG_FILE, 0640);
        return true;
    }
    return false;
}

/**
 * Genera o restituisce il token CSRF per la sessione corrente.
 */
function get_csrf_token(): string {
    start_secure_session();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/**
 * Verifica il token CSRF inviato via POST.
 */
function verify_csrf_token(?string $token): bool {
    start_secure_session();
    if (empty($_SESSION['csrf_token']) || !is_string($token)) {
        return false;
    }
    return hash_equals($_SESSION['csrf_token'], $token);
}

/**
 * Verifica se Firebase Realtime Database è configurato.
 */
function is_firebase_rtdb_configured(array $config): bool {
    $fb = $config['firebase'] ?? [];
    return !empty(trim((string)($fb['apiKey'] ?? '')))
        && !empty(trim((string)($fb['databaseURL'] ?? '')))
        && !empty(trim((string)($fb['projectId'] ?? '')));
}

/**
 * Verifica se Firebase Storage è configurato e selezionato.
 */
function is_firebase_storage_active(array $config): bool {
    $fb = $config['firebase'] ?? [];
    return ($config['storageMode'] ?? 'local_php') === 'firebase_storage'
        && is_firebase_rtdb_configured($config)
        && !empty(trim((string)($fb['storageBucket'] ?? '')));
}

/**
 * Restituisce i profili pubblici delle bambine (SENZA pinHash).
 */
function get_public_kid_profiles(array $config): array {
    $result = [];
    foreach ($config['kids'] ?? [] as $kid) {
        $result[] = [
            'id' => (string)($kid['id'] ?? ''),
            'name' => (string)($kid['name'] ?? 'Utente'),
            'avatar' => (string)($kid['avatar'] ?? '⭐'),
            'color' => (string)($kid['color'] ?? '#ff4d94'),
        ];
    }
    return $result;
}

/**
 * Trova un profilo bambina completo tramite ID.
 */
function find_kid_by_id(array $config, string $id): ?array {
    foreach ($config['kids'] ?? [] as $kid) {
        if (($kid['id'] ?? '') === $id) {
            return $kid;
        }
    }
    return null;
}

/**
 * Costruisce l'URL completo della pagina upload.php per il QR code.
 */
function get_upload_page_url(): string {
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
    $scheme = $isHttps ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return $scheme . '://' . $host . $scriptDir . '/upload.php';
}

/**
 * Invia una risposta JSON e termina l'esecuzione.
 */
function send_json(array $payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Escape HTML sicuro per output nei template PHP.
 */
function h(?string $value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/**
 * Stato predefinito del progetto locale (usato quando Firebase RTDB non è ancora configurato).
 */
function get_default_project_state(): array {
    return [
        'media' => new stdClass(),
        'timeline' => [
            'tracks' => [
                'titles' => new stdClass(),
                'visual' => new stdClass(),
                'audio' => new stdClass(),
            ],
        ],
        'presence' => new stdClass(),
        'updatedAt' => (int)(microtime(true) * 1000),
    ];
}

/**
 * Legge lo stato del progetto locale da data/project_state.json.
 */
function load_local_project_state(): array {
    $dir = dirname(LOCAL_STATE_FILE);
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    if (!file_exists(LOCAL_STATE_FILE)) {
        $initial = get_default_project_state();
        file_put_contents(LOCAL_STATE_FILE, json_encode($initial, JSON_PRETTY_PRINT), LOCK_EX);
        return json_decode(json_encode($initial), true);
    }
    $raw = file_get_contents(LOCAL_STATE_FILE);
    $data = json_decode($raw ?: '', true);
    if (!is_array($data)) {
        return json_decode(json_encode(get_default_project_state()), true);
    }
    return $data;
}

/**
 * Salva lo stato del progetto locale in data/project_state.json con lock esclusivo.
 */
function save_local_project_state(array $state): bool {
    $dir = dirname(LOCAL_STATE_FILE);
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    $state['updatedAt'] = (int)(microtime(true) * 1000);
    $json = json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }
    return file_put_contents(LOCAL_STATE_FILE, $json, LOCK_EX) !== false;
}
