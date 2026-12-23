<?php
declare(strict_types=1);

// أداة استيراد لمرة واحدة فقط لنقل backup/data-store.json إلى قاعدة MySQL على Hostinger.
// احذف هذا الملف فوراً بعد نجاح الاستيراد!

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$configCandidates = [
    dirname(__DIR__, 3) . '/config.php',
    dirname(__DIR__, 2) . '/config.php',
    dirname(__DIR__) . '/config.php',
    __DIR__ . '/config.php',
    __DIR__ . '/api/config.php',
];
$config = null;
foreach ($configCandidates as $p) {
    if (is_file($p)) {
        $loaded = require $p;
        if (is_array($loaded)) {
            $config = $loaded;
            break;
        }
    }
}
if (!$config) {
    http_response_code(500);
    echo json_encode(['error' => 'config.php not found.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$expectedToken = (string)($config['setup_token'] ?? '');
$providedToken = (string)($_GET['token'] ?? '');
if (
    $expectedToken === '' ||
    $expectedToken === 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET' ||
    strlen($expectedToken) < 16 ||
    !hash_equals($expectedToken, $providedToken)
) {
    http_response_code(403);
    echo json_encode(['error' => 'Forbidden: set a strong setup_token in config.php and pass ?token=...'], JSON_UNESCAPED_UNICODE);
    exit;
}

$backupCandidates = [
    dirname(__DIR__, 3) . '/storage/data-store.json',
    dirname(__DIR__, 2) . '/storage/data-store.json',
    dirname(__DIR__) . '/storage/data-store.json',
    dirname(__DIR__) . '/backup/data-store.json',
    __DIR__ . '/storage/data-store.json',
    __DIR__ . '/backup/data-store.json',
];
$backupPath = null;
foreach ($backupCandidates as $bp) {
    if (is_file($bp)) {
        $backupPath = $bp;
        break;
    }
}
if (!$backupPath) {
    http_response_code(404);
    echo json_encode(['error' => 'data-store.json not found in ../storage/ or ../backup/.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$raw = file_get_contents($backupPath);
$data = $raw !== false ? json_decode($raw, true) : null;
if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid JSON in data-store.json.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$dsn = sprintf(
    'mysql:host=%s;dbname=%s;charset=%s',
    (string)($config['db_host'] ?? 'localhost'),
    (string)($config['db_name'] ?? ''),
    (string)($config['db_charset'] ?? 'utf8mb4')
);
$pdo = new PDO($dsn, (string)$config['db_user'], (string)$config['db_pass'], [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_EMULATE_PREPARES => false,
]);

// إنشاء الجدول تلقائياً إن لم يكن موجوداً
$pdo->exec(
    'CREATE TABLE IF NOT EXISTS `crm_store` (
        `store_key` VARCHAR(64) NOT NULL,
        `json_value` LONGTEXT NOT NULL,
        `updated_at` VARCHAR(40) NOT NULL,
        PRIMARY KEY (`store_key`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

$checkStmt = $pdo->prepare('SELECT `json_value` FROM `crm_store` WHERE `store_key` = :k');
$checkStmt->execute([':k' => 'tasks']);
$existing = $checkStmt->fetchColumn();
$force = (string)($_GET['force'] ?? '') === '1';
if ($existing !== false && !$force) {
    http_response_code(409);
    echo json_encode(['error' => 'Data already exists in MySQL. Pass &force=1 to overwrite, then DELETE this script.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$ts = gmdate('Y-m-d\TH:i:s.000\Z');
$data['updatedAt'] = $data['updatedAt'] ?? $ts;
$data['tasksUpdatedAt'] = $data['tasksUpdatedAt'] ?? $ts;
$data['attendanceUpdatedAt'] = $data['attendanceUpdatedAt'] ?? $ts;

$stmt = $pdo->prepare(
    'INSERT INTO `crm_store` (`store_key`, `json_value`, `updated_at`) VALUES (:k, :v, :u)
     ON DUPLICATE KEY UPDATE `json_value` = VALUES(`json_value`), `updated_at` = VALUES(`updated_at`)'
);

$pdo->beginTransaction();
$keysImported = 0;
foreach ($data as $key => $val) {
    $encoded = json_encode($val, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($encoded === false) continue;
    $stmt->execute([
        ':k' => (string)$key,
        ':v' => $encoded,
        ':u' => $ts,
    ]);
    $keysImported++;
}
$pdo->commit();

echo json_encode([
    'success' => true,
    'keysImported' => $keysImported,
    'tasksCount' => is_array($data['tasks'] ?? null) ? count($data['tasks']) : 0,
    'teamCount' => is_array($data['team'] ?? null) ? count($data['team']) : 0,
    'reminder' => 'DELETE import_from_backup.php and data-store.json immediately after verifying /api/health and your app!',
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
