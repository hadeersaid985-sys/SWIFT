<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

function loadConfig(): array {
    $candidates = [
        dirname(__DIR__, 4) . '/config.php',
        dirname(__DIR__, 3) . '/config.php',
        dirname(__DIR__, 2) . '/config.php', // خارج public_html (الأكثر أماناً)
        dirname(__DIR__) . '/config.php',
        __DIR__ . '/config.php',
    ];
    foreach ($candidates as $path) {
        if (is_file($path)) {
            $cfg = require $path;
            if (is_array($cfg)) {
                return $cfg;
            }
        }
    }
    jsonOut(['error' => 'Server configuration file (config.php) is missing.'], 500);
    exit;
}

function jsonOut(array $payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function applyCors(array $config): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = $config['allowed_origins'] ?? [];
    if ($origin !== '' && is_array($allowed) && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Cache-Control, Pragma, X-Requested-With');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

$config = loadConfig();
applyCors($config);

function getDb(array $config): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $host = (string)($config['db_host'] ?? 'localhost');
    $name = (string)($config['db_name'] ?? '');
    $user = (string)($config['db_user'] ?? '');
    $pass = (string)($config['db_pass'] ?? '');
    $charset = (string)($config['db_charset'] ?? 'utf8mb4');
    $dsn = "mysql:host={$host};dbname={$name};charset={$charset}";
    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        return $pdo;
    } catch (Throwable $e) {
        jsonOut(['error' => 'Database connection failed.'], 500);
        exit;
    }
}

function nowIso(): string {
    return gmdate('Y-m-d\TH:i:s.000\Z');
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function readStore(PDO $pdo): array {
    $stmt = $pdo->prepare('SELECT `store_key`, `json_value` FROM `crm_store`');
    $stmt->execute();
    $rows = $stmt->fetchAll();

    $data = [
        'version' => '1.0',
        'system' => 'SWIFTMYND / tazkoraio',
        'brandConfig' => new stdClass(),
        'team' => [],
        'tasks' => [],
        'deletedTasks' => [],
        'leads' => [],
        'deletedLeadIds' => [],
        'deals' => [],
        'meetings' => [],
        'emails' => [],
        'clientRenewals' => [],
        'marketingBoards' => [],
        'deletedMarketingCardIds' => [],
        'deletedMarketingListIds' => [],
        'reports' => [],
        'activities' => [],
        'notifications' => [],
        'attendanceRecords' => [],
        'companyExpenses' => [],
        'monthlyPayrolls' => [],
        'deletedTeamMemberIds' => [],
        'chatMessages' => [],
        'chatChannels' => [],
        'deletedChatMessageIds' => [],
        'deletedChatChannelIds' => [],
        'seoTeamMemberIds' => [],
        'seoExcelTemplate' => null,
        'seoDailyEntries' => [],
        'updatedAt' => '',
        'tasksUpdatedAt' => '',
        'attendanceUpdatedAt' => '',
    ];

    foreach ($rows as $row) {
        $k = (string)$row['store_key'];
        $decoded = json_decode((string)$row['json_value'], true);
        if ($decoded !== null || (string)$row['json_value'] === 'null') {
            $data[$k] = $decoded;
        }
    }
    return $data;
}

function writeStoreKeys(PDO $pdo, array $updates): void {
    $ts = nowIso();
    $stmt = $pdo->prepare(
        'INSERT INTO `crm_store` (`store_key`, `json_value`, `updated_at`) VALUES (:k, :v, :u)
         ON DUPLICATE KEY UPDATE `json_value` = VALUES(`json_value`), `updated_at` = VALUES(`updated_at`)'
    );
    $pdo->beginTransaction();
    try {
        foreach ($updates as $key => $value) {
            $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($encoded === false) {
                continue;
            }
            $stmt->execute([
                ':k' => (string)$key,
                ':v' => $encoded,
                ':u' => $ts,
            ]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        jsonOut(['error' => 'Database write failed.'], 500);
    }
}

function isDemoTaskId(string $id): bool {
    $norm = strtolower(trim($id));
    if ($norm === '') return false;
    return (bool)preg_match('/^task-(10[1-9]|11[0-9]|120|[1-9])$/', $norm) || $norm === 'task-mgr-private-1';
}

function mergeById(array $current, array $incoming, array $deletedIds = [], bool $preferCompleted = false): array {
    $delSet = array_flip(array_map('strval', $deletedIds));
    $map = [];
    foreach ($current as $item) {
        if (!is_array($item) || empty($item['id'])) continue;
        $id = (string)$item['id'];
        if (isset($delSet[$id])) continue;
        $map[$id] = $item;
    }
    foreach ($incoming as $item) {
        if (!is_array($item) || empty($item['id'])) continue;
        $id = (string)$item['id'];
        if (isset($delSet[$id])) continue;
        if (!isset($map[$id])) {
            $map[$id] = $item;
            continue;
        }
        $prev = $map[$id];
        $prevTs = isset($prev['updatedAt']) ? strtotime((string)$prev['updatedAt']) : 0;
        $incTs = isset($item['updatedAt']) ? strtotime((string)$item['updatedAt']) : 0;
        $merged = ($incTs >= $prevTs) ? array_merge($prev, $item) : array_merge($item, $prev);
        if ($preferCompleted) {
            $prevDone = ($prev['status'] ?? '') === 'completed';
            $incDone = ($item['status'] ?? '') === 'completed';
            if ($prevDone && !$incDone && empty($item['explicitStatusRevert'])) {
                $merged['status'] = 'completed';
                $merged['completedAt'] = $prev['completedAt'] ?? nowIso();
                unset($merged['timerStartedAt']);
            }
        }
        $map[$id] = $merged;
    }
    return array_values($map);
}

function mergeNotifications(array $current, array $incoming, int $limit = 150): array {
    $map = [];
    foreach ($incoming as $n) {
        if (is_array($n) && !empty($n['id'])) $map[(string)$n['id']] = $n;
    }
    foreach ($current as $n) {
        if (is_array($n) && !empty($n['id']) && !isset($map[(string)$n['id']])) $map[(string)$n['id']] = $n;
    }
    return array_slice(array_values($map), 0, $limit);
}

function getRequestPath(): string {
    $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $pos = strpos($uri, '/api/');
    if ($pos !== false) {
        return rtrim(substr($uri, $pos), '/') ?: '/api';
    }
    return rtrim($uri, '/') ?: '/';
}

function ensureUploadsDir(array $config): string {
    $dir = (string)($config['uploads_dir'] ?? (dirname(__DIR__) . '/storage/chat-uploads'));
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    $htaccess = $dir . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents($htaccess, "Options -Indexes -ExecCGI\n<FilesMatch \"\\.(php|phtml|php5|php7|php8|phar|htaccess)$\">\n  Require all denied\n</FilesMatch>\n");
    }
    return $dir;
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$path = getRequestPath();

// Public health endpoint (does not open DB if just checking routing? Check DB quickly to verify setup!)
if ($method === 'GET' && $path === '/api/health') {
    $pdo = getDb($config);
    $pdo->query('SELECT 1');
    jsonOut([
        'status' => 'ok',
        'engine' => 'hostinger-php-mysql',
        'timestamp' => nowIso(),
    ]);
}

// Lightweight SSE endpoint for shared hosting (closes quickly so PHP workers are never exhausted)
if ($method === 'GET' && $path === '/api/live-sync') {
    header('Content-Type: text/event-stream; charset=utf-8');
    header('X-Accel-Buffering: no');
    echo "retry: 5000\n";
    echo "data: " . json_encode(['type' => 'CONNECTED', 'timestamp' => nowIso()]) . "\n\n";
    @ob_flush();
    @flush();
    exit;
}

$pdo = getDb($config);

// GET /api/public/client-portal/{token}
if ($method === 'GET' && preg_match('#^/api/public/client-portal/([a-zA-Z0-9_-]{4,128})$#', $path, $m)) {
    $token = $m[1];
    $data = readStore($pdo);
    $renewals = is_array($data['clientRenewals'] ?? null) ? $data['clientRenewals'] : [];
    foreach ($renewals as $r) {
        if (
            is_array($r) &&
            !empty($r['portalEnabled']) &&
            (($r['portalShareToken'] ?? '') === $token || ($r['portalToken'] ?? '') === $token)
        ) {
            $monthlyTasks = is_array($r['monthlyTasks'] ?? null) ? $r['monthlyTasks'] : [];
            $completedTasks = count(array_filter($monthlyTasks, fn($t) => is_array($t) && !empty($t['completed'])));
            $brand = is_array($data['brandConfig'] ?? null) ? $data['brandConfig'] : [];
            jsonOut([
                'brandName' => $brand['companyName'] ?? 'SWIFTMYND',
                'brandLogo' => $brand['logoUrl'] ?? '',
                'client' => [
                    'clientName' => $r['clientName'] ?? '',
                    'company' => $r['company'] ?? '',
                    'serviceType' => $r['serviceType'] ?? '',
                    'status' => $r['status'] ?? '',
                    'renewalDate' => $r['renewalDate'] ?? '',
                ],
                'summary' => [
                    'total' => count($monthlyTasks),
                    'completed' => $completedTasks,
                    'active' => max(0, count($monthlyTasks) - $completedTasks),
                ],
                'tasks' => array_map(fn($t) => [
                    'id' => $t['id'] ?? '',
                    'title' => $t['title'] ?? '',
                    'completed' => !empty($t['completed']),
                    'status' => !empty($t['completed']) ? 'completed' : 'active',
                    'dueDate' => $t['dueDate'] ?? '',
                ], $monthlyTasks),
            ]);
        }
    }
    jsonOut(['error' => 'رابط متابعة العميل غير صالح أو غير مفعل'], 404);
}

// GET /api/data
if ($method === 'GET' && $path === '/api/data') {
    jsonOut(readStore($pdo));
}

// GET /api/tasks
if ($method === 'GET' && $path === '/api/tasks') {
    $data = readStore($pdo);
    $version = (string)($data['tasksUpdatedAt'] ?: ($data['updatedAt'] ?? ''));
    $since = isset($_GET['since']) ? trim((string)$_GET['since']) : '';
    if ($since !== '' && $version !== '' && $since === $version) {
        jsonOut(['unchanged' => true, 'updatedAt' => $data['updatedAt'] ?? '', 'tasksUpdatedAt' => $version]);
    }
    jsonOut([
        'tasks' => $data['tasks'] ?? [],
        'deletedTasks' => $data['deletedTasks'] ?? [],
        'notifications' => $data['notifications'] ?? [],
        'team' => $data['team'] ?? [],
        'clientRenewals' => $data['clientRenewals'] ?? [],
        'leads' => $data['leads'] ?? [],
        'deletedLeadIds' => $data['deletedLeadIds'] ?? [],
        'attendanceRecords' => $data['attendanceRecords'] ?? [],
        'meetings' => $data['meetings'] ?? [],
        'updatedAt' => $data['updatedAt'] ?? '',
        'tasksUpdatedAt' => $version,
    ]);
}

// POST /api/tasks
if ($method === 'POST' && $path === '/api/tasks') {
    $body = readJsonBody();
    $task = $body['task'] ?? null;
    if (!is_array($task) || empty($task['id'])) {
        jsonOut(['error' => 'Task and Task ID are required'], 400);
    }
    $taskId = (string)$task['id'];
    if (isDemoTaskId($taskId)) {
        jsonOut(['success' => true, 'ignoredDemoTask' => true, 'taskId' => $taskId]);
    }
    $data = readStore($pdo);
    $ts = nowIso();
    $task['updatedAt'] = $task['updatedAt'] ?? $ts;

    $deleted = array_values(array_filter(
        is_array($data['deletedTasks'] ?? null) ? $data['deletedTasks'] : [],
        fn($d) => is_array($d) && (string)($d['id'] ?? '') !== $taskId
    ));
    $tasks = mergeById(is_array($data['tasks'] ?? null) ? $data['tasks'] : [], [$task], [], true);
    $updates = [
        'tasks' => $tasks,
        'deletedTasks' => $deleted,
        'tasksUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ];
    if (!empty($body['notifications']) && is_array($body['notifications'])) {
        $updates['notifications'] = mergeNotifications(
            is_array($data['notifications'] ?? null) ? $data['notifications'] : [],
            $body['notifications']
        );
    }
    if (!empty($body['activity']) && is_array($body['activity'])) {
        $acts = is_array($data['activities'] ?? null) ? $data['activities'] : [];
        array_unshift($acts, $body['activity']);
        $updates['activities'] = array_slice($acts, 0, 200);
    }
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'task' => $task, 'tasksUpdatedAt' => $ts]);
}

// POST /api/tasks/delete or DELETE /api/tasks/{id}
if (
    ($method === 'POST' && $path === '/api/tasks/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/tasks/([^/]+)$#', $path, $dm))
) {
    $body = readJsonBody();
    $taskId = (string)($dm[1] ?? ($body['taskId'] ?? ($body['id'] ?? '')));
    if ($taskId === '') jsonOut(['error' => 'taskId required'], 400);

    $data = readStore($pdo);
    $ts = nowIso();
    $tasks = is_array($data['tasks'] ?? null) ? $data['tasks'] : [];
    $target = is_array($body['task'] ?? null) ? $body['task'] : ['id' => $taskId];
    foreach ($tasks as $t) {
        if (is_array($t) && (string)($t['id'] ?? '') === $taskId) {
            $target = $t;
            break;
        }
    }
    $target['completedAt'] = $target['completedAt'] ?? $ts;
    $remaining = array_values(array_filter($tasks, fn($t) => is_array($t) && (string)($t['id'] ?? '') !== $taskId));
    $deleted = array_values(array_filter(
        is_array($data['deletedTasks'] ?? null) ? $data['deletedTasks'] : [],
        fn($d) => is_array($d) && (string)($d['id'] ?? '') !== $taskId
    ));
    array_unshift($deleted, $target);
    writeStoreKeys($pdo, [
        'tasks' => $remaining,
        'deletedTasks' => $deleted,
        'tasksUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'deletedTaskId' => $taskId, 'tasksUpdatedAt' => $ts]);
}

// POST /api/tasks/delete-bulk
if ($method === 'POST' && $path === '/api/tasks/delete-bulk') {
    $body = readJsonBody();
    $ids = array_values(array_filter(array_map('strval', is_array($body['taskIds'] ?? null) ? $body['taskIds'] : [])));
    if (empty($ids)) jsonOut(['error' => 'taskIds required'], 400);
    $idSet = array_flip($ids);

    $data = readStore($pdo);
    $ts = nowIso();
    $tasks = is_array($data['tasks'] ?? null) ? $data['tasks'] : [];
    $toDelete = [];
    $remaining = [];
    foreach ($tasks as $t) {
        if (!is_array($t) || empty($t['id'])) continue;
        if (isset($idSet[(string)$t['id']])) {
            $t['completedAt'] = $t['completedAt'] ?? $ts;
            $toDelete[] = $t;
        } else {
            $remaining[] = $t;
        }
    }
    $existingDel = array_values(array_filter(
        is_array($data['deletedTasks'] ?? null) ? $data['deletedTasks'] : [],
        fn($d) => is_array($d) && !isset($idSet[(string)($d['id'] ?? '')])
    ));
    writeStoreKeys($pdo, [
        'tasks' => $remaining,
        'deletedTasks' => array_merge($toDelete, $existingDel),
        'tasksUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'deletedTaskIds' => $ids, 'tasksUpdatedAt' => $ts]);
}

// POST /api/tasks/restore
if ($method === 'POST' && $path === '/api/tasks/restore') {
    $body = readJsonBody();
    $taskId = (string)($body['taskId'] ?? ($body['id'] ?? ''));
    if ($taskId === '') jsonOut(['error' => 'taskId required'], 400);

    $data = readStore($pdo);
    $ts = nowIso();
    $deleted = is_array($data['deletedTasks'] ?? null) ? $data['deletedTasks'] : [];
    $restored = is_array($body['task'] ?? null) ? $body['task'] : null;
    $newDeleted = [];
    foreach ($deleted as $d) {
        if (is_array($d) && (string)($d['id'] ?? '') === $taskId) {
            if ($restored === null) $restored = $d;
        } else {
            $newDeleted[] = $d;
        }
    }
    $tasks = is_array($data['tasks'] ?? null) ? $data['tasks'] : [];
    if ($restored !== null) {
        $restored['updatedAt'] = $ts;
        $tasks = mergeById($tasks, [$restored], [], false);
    }
    writeStoreKeys($pdo, [
        'tasks' => $tasks,
        'deletedTasks' => $newDeleted,
        'tasksUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'taskId' => $taskId, 'tasksUpdatedAt' => $ts]);
}

// POST /api/tasks/comment
if ($method === 'POST' && $path === '/api/tasks/comment') {
    $body = readJsonBody();
    $taskId = (string)($body['taskId'] ?? '');
    $comment = $body['comment'] ?? null;
    if ($taskId === '' || !is_array($comment)) jsonOut(['error' => 'taskId and comment required'], 400);

    $data = readStore($pdo);
    $ts = nowIso();
    $tasks = is_array($data['tasks'] ?? null) ? $data['tasks'] : [];
    foreach ($tasks as &$t) {
        if (is_array($t) && (string)($t['id'] ?? '') === $taskId) {
            $comments = is_array($t['comments'] ?? null) ? $t['comments'] : [];
            $cid = (string)($comment['id'] ?? '');
            $exists = false;
            foreach ($comments as $c) {
                if ($cid !== '' && is_array($c) && (string)($c['id'] ?? '') === $cid) {
                    $exists = true;
                    break;
                }
            }
            if (!$exists) {
                $comments[] = $comment;
            }
            $t['comments'] = $comments;
            $t['updatedAt'] = $ts;
            break;
        }
    }
    unset($t);
    $updates = ['tasks' => $tasks, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts];
    if (!empty($body['notifications']) && is_array($body['notifications'])) {
        $updates['notifications'] = mergeNotifications(
            is_array($data['notifications'] ?? null) ? $data['notifications'] : [],
            $body['notifications']
        );
    }
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'taskId' => $taskId, 'tasksUpdatedAt' => $ts]);
}

// GET / POST / DELETE /api/attendance
if ($method === 'GET' && $path === '/api/attendance') {
    $data = readStore($pdo);
    $version = (string)($data['attendanceUpdatedAt'] ?: ($data['updatedAt'] ?? ''));
    $since = isset($_GET['since']) ? trim((string)$_GET['since']) : '';
    if ($since !== '' && $version !== '' && $since === $version) {
        jsonOut(['unchanged' => true, 'attendanceUpdatedAt' => $version]);
    }
    jsonOut([
        'attendanceRecords' => $data['attendanceRecords'] ?? [],
        'attendanceUpdatedAt' => $version,
    ]);
}
if ($method === 'POST' && $path === '/api/attendance') {
    $body = readJsonBody();
    $incoming = is_array($body['records'] ?? null) ? $body['records'] : (is_array($body['record'] ?? null) ? [$body['record']] : []);
    if (empty($incoming)) jsonOut(['error' => 'record or records required'], 400);
    $data = readStore($pdo);
    $ts = nowIso();
    foreach ($incoming as &$r) {
        if (is_array($r)) $r['updatedAt'] = $r['updatedAt'] ?? $ts;
    }
    unset($r);
    $merged = mergeById(is_array($data['attendanceRecords'] ?? null) ? $data['attendanceRecords'] : [], $incoming);
    writeStoreKeys($pdo, [
        'attendanceRecords' => $merged,
        'attendanceUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'attendanceRecords' => $merged, 'attendanceUpdatedAt' => $ts]);
}
if ($method === 'DELETE' && preg_match('#^/api/attendance/([^/]+)$#', $path, $am)) {
    $id = urldecode($am[1]);
    $data = readStore($pdo);
    $ts = nowIso();
    $filtered = array_values(array_filter(
        is_array($data['attendanceRecords'] ?? null) ? $data['attendanceRecords'] : [],
        fn($r) => is_array($r) && (string)($r['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['attendanceRecords' => $filtered, 'attendanceUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'attendanceRecords' => $filtered]);
}

// Generic simple collections: renewals, leads, meetings
if ($method === 'GET' && $path === '/api/renewals') {
    $data = readStore($pdo);
    jsonOut(['clientRenewals' => $data['clientRenewals'] ?? []]);
}
if ($method === 'POST' && $path === '/api/renewals') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $ts = nowIso();
    $list = is_array($body['clientRenewals'] ?? null)
        ? $body['clientRenewals']
        : mergeById(is_array($data['clientRenewals'] ?? null) ? $data['clientRenewals'] : [], is_array($body['renewal'] ?? null) ? [$body['renewal']] : []);
    writeStoreKeys($pdo, ['clientRenewals' => $list, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'clientRenewals' => $list]);
}
if ($method === 'POST' && $path === '/api/renewals/delete') {
    $body = readJsonBody();
    $id = (string)($body['renewalId'] ?? ($body['id'] ?? ''));
    $data = readStore($pdo);
    $list = array_values(array_filter(
        is_array($data['clientRenewals'] ?? null) ? $data['clientRenewals'] : [],
        fn($r) => is_array($r) && (string)($r['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['clientRenewals' => $list, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'clientRenewals' => $list]);
}

if ($method === 'GET' && $path === '/api/leads') {
    $data = readStore($pdo);
    jsonOut(['leads' => $data['leads'] ?? [], 'deletedLeadIds' => $data['deletedLeadIds'] ?? []]);
}
if ($method === 'POST' && $path === '/api/leads') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $ts = nowIso();
    $delIds = is_array($data['deletedLeadIds'] ?? null) ? $data['deletedLeadIds'] : [];
    if (is_array($body['lead'] ?? null) && !empty($body['lead']['id'])) {
        $lid = (string)$body['lead']['id'];
        $delIds = array_values(array_filter($delIds, fn($x) => (string)$x !== $lid));
    }
    $list = is_array($body['leads'] ?? null)
        ? $body['leads']
        : mergeById(is_array($data['leads'] ?? null) ? $data['leads'] : [], is_array($body['lead'] ?? null) ? [$body['lead']] : [], $delIds);
    writeStoreKeys($pdo, ['leads' => $list, 'deletedLeadIds' => $delIds, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'leads' => $list, 'deletedLeadIds' => $delIds]);
}
if (
    ($method === 'POST' && $path === '/api/leads/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/leads/([^/]+)$#', $path, $lm))
) {
    $body = readJsonBody();
    $id = (string)($lm[1] ?? ($body['leadId'] ?? ($body['id'] ?? '')));
    $data = readStore($pdo);
    $delIds = array_values(array_unique(array_merge(is_array($data['deletedLeadIds'] ?? null) ? $data['deletedLeadIds'] : [], [$id])));
    $list = array_values(array_filter(
        is_array($data['leads'] ?? null) ? $data['leads'] : [],
        fn($l) => is_array($l) && (string)($l['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['leads' => $list, 'deletedLeadIds' => $delIds, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'leads' => $list, 'deletedLeadIds' => $delIds]);
}

if ($method === 'GET' && $path === '/api/meetings') {
    $data = readStore($pdo);
    jsonOut(['meetings' => $data['meetings'] ?? []]);
}
if ($method === 'POST' && $path === '/api/meetings') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $list = is_array($body['meetings'] ?? null)
        ? $body['meetings']
        : mergeById(is_array($data['meetings'] ?? null) ? $data['meetings'] : [], is_array($body['meeting'] ?? null) ? [$body['meeting']] : []);
    writeStoreKeys($pdo, ['meetings' => $list, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'meetings' => $list]);
}
if (
    ($method === 'POST' && $path === '/api/meetings/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/meetings/([^/]+)$#', $path, $mm))
) {
    $body = readJsonBody();
    $id = (string)($mm[1] ?? ($body['meetingId'] ?? ($body['id'] ?? '')));
    $data = readStore($pdo);
    $list = array_values(array_filter(
        is_array($data['meetings'] ?? null) ? $data['meetings'] : [],
        fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['meetings' => $list, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'meetings' => $list]);
}

// Marketing deletions
if ($method === 'POST' && $path === '/api/marketing/delete-card') {
    $body = readJsonBody();
    $cardId = (string)($body['cardId'] ?? '');
    $data = readStore($pdo);
    $del = array_values(array_unique(array_merge(is_array($data['deletedMarketingCardIds'] ?? null) ? $data['deletedMarketingCardIds'] : [], [$cardId])));
    writeStoreKeys($pdo, ['deletedMarketingCardIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'deletedMarketingCardIds' => $del]);
}
if ($method === 'POST' && $path === '/api/marketing/delete-list') {
    $body = readJsonBody();
    $listId = (string)($body['listId'] ?? '');
    $data = readStore($pdo);
    $del = array_values(array_unique(array_merge(is_array($data['deletedMarketingListIds'] ?? null) ? $data['deletedMarketingListIds'] : [], [$listId])));
    writeStoreKeys($pdo, ['deletedMarketingListIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'deletedMarketingListIds' => $del]);
}

// Team / Profile
if ($method === 'DELETE' && preg_match('#^/api/team/([^/]+)$#', $path, $tm)) {
    $id = urldecode($tm[1]);
    $data = readStore($pdo);
    $del = array_values(array_unique(array_merge(is_array($data['deletedTeamMemberIds'] ?? null) ? $data['deletedTeamMemberIds'] : [], [$id])));
    $team = array_values(array_filter(
        is_array($data['team'] ?? null) ? $data['team'] : [],
        fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['team' => $team, 'deletedTeamMemberIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'team' => $team]);
}
if ($method === 'POST' && $path === '/api/profile') {
    $body = readJsonBody();
    $member = $body['member'] ?? ($body['user'] ?? $body);
    if (!is_array($member) || empty($member['id'])) {
        jsonOut(['error' => 'member id required'], 400);
    }
    $data = readStore($pdo);
    $team = mergeById(is_array($data['team'] ?? null) ? $data['team'] : [], [$member]);
    writeStoreKeys($pdo, ['team' => $team, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'team' => $team]);
}

// SEO reports
if ($method === 'GET' && $path === '/api/seo-reports') {
    $data = readStore($pdo);
    jsonOut([
        'seoTeamMemberIds' => $data['seoTeamMemberIds'] ?? [],
        'seoExcelTemplate' => $data['seoExcelTemplate'] ?? null,
        'seoDailyEntries' => $data['seoDailyEntries'] ?? [],
    ]);
}
if ($method === 'POST' && $path === '/api/seo-reports') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $updates = ['updatedAt' => nowIso()];
    if (is_array($body['seoTeamMemberIds'] ?? null)) {
        $updates['seoTeamMemberIds'] = array_values(array_unique(array_filter($body['seoTeamMemberIds'])));
    }
    if (is_array($body['seoExcelTemplate'] ?? null) && is_array($body['seoExcelTemplate']['columns'] ?? null)) {
        $updates['seoExcelTemplate'] = $body['seoExcelTemplate'];
    }
    $entries = is_array($data['seoDailyEntries'] ?? null) ? $data['seoDailyEntries'] : [];
    if (!empty($body['deleteEntryId'])) {
        $delId = (string)$body['deleteEntryId'];
        $entries = array_values(array_filter($entries, fn($e) => is_array($e) && (string)($e['id'] ?? '') !== $delId));
    } elseif (is_array($body['seoDailyEntries'] ?? null)) {
        $entries = mergeById($entries, $body['seoDailyEntries']);
    } elseif (is_array($body['entry'] ?? null)) {
        $entries = mergeById($entries, [$body['entry']]);
    }
    $updates['seoDailyEntries'] = $entries;
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'seoDailyEntries' => $entries]);
}

// Chat API
if ($method === 'GET' && $path === '/api/chat') {
    $data = readStore($pdo);
    jsonOut([
        'messages' => $data['chatMessages'] ?? [],
        'channels' => $data['chatChannels'] ?? [],
        'deletedMessageIds' => $data['deletedChatMessageIds'] ?? [],
        'deletedChannelIds' => $data['deletedChatChannelIds'] ?? [],
    ]);
}
if ($method === 'POST' && $path === '/api/chat/sync') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $delMsgs = is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [];
    $delChs = is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [];
    $msgs = mergeById(is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [], is_array($body['messages'] ?? null) ? $body['messages'] : [], $delMsgs);
    $chs = mergeById(is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [], is_array($body['channels'] ?? null) ? $body['channels'] : [], $delChs);
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'chatChannels' => $chs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'messages' => $msgs, 'channels' => $chs]);
}
if ($method === 'POST' && $path === '/api/chat') {
    $body = readJsonBody();
    $msg = $body['message'] ?? $body;
    if (!is_array($msg) || empty($msg['id'])) jsonOut(['error' => 'message id required'], 400);
    $data = readStore($pdo);
    $delMsgs = is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [];
    $msgs = mergeById(is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [], [$msg], $delMsgs);
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'message' => $msg]);
}
if ($method === 'POST' && $path === '/api/chat/read') {
    $body = readJsonBody();
    $readerId = (string)($body['readerId'] ?? '');
    $ids = array_flip(array_map('strval', is_array($body['messageIds'] ?? null) ? $body['messageIds'] : []));
    $data = readStore($pdo);
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    foreach ($msgs as &$m) {
        if (is_array($m) && isset($ids[(string)($m['id'] ?? '')]) && $readerId !== '') {
            $rb = is_array($m['readBy'] ?? null) ? $m['readBy'] : [];
            if (!in_array($readerId, $rb, true)) $rb[] = $readerId;
            $m['readBy'] = $rb;
        }
    }
    unset($m);
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}
if ($method === 'POST' && $path === '/api/chat/reaction') {
    $body = readJsonBody();
    $msgId = (string)($body['messageId'] ?? '');
    $reactions = $body['reactions'] ?? null;
    $data = readStore($pdo);
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    foreach ($msgs as &$m) {
        if (is_array($m) && (string)($m['id'] ?? '') === $msgId && is_array($reactions)) {
            $m['reactions'] = $reactions;
        }
    }
    unset($m);
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}
if ($method === 'POST' && $path === '/api/chat/edit') {
    $body = readJsonBody();
    $msgId = (string)($body['messageId'] ?? '');
    $newText = (string)($body['text'] ?? '');
    $data = readStore($pdo);
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    foreach ($msgs as &$m) {
        if (is_array($m) && (string)($m['id'] ?? '') === $msgId) {
            $m['text'] = $newText;
            $m['editedAt'] = nowIso();
        }
    }
    unset($m);
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}
if ($method === 'POST' && $path === '/api/chat/delete') {
    $body = readJsonBody();
    $msgId = (string)($body['messageId'] ?? ($body['id'] ?? ''));
    $data = readStore($pdo);
    $del = array_values(array_unique(array_merge(is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [], [$msgId])));
    $msgs = array_values(array_filter(is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [], fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $msgId));
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'deletedChatMessageIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}
if ($method === 'POST' && $path === '/api/chat/clear') {
    $body = readJsonBody();
    $channelId = isset($body['channelId']) ? (string)$body['channelId'] : '';
    $data = readStore($pdo);
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    if ($channelId !== '') {
        $msgs = array_values(array_filter($msgs, fn($m) => is_array($m) && (string)($m['channelId'] ?? '') !== $channelId));
    } else {
        $msgs = [];
    }
    writeStoreKeys($pdo, ['chatMessages' => $msgs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}
if ($method === 'POST' && $path === '/api/chat/channels') {
    $body = readJsonBody();
    $ch = $body['channel'] ?? $body;
    if (!is_array($ch) || empty($ch['id'])) jsonOut(['error' => 'channel id required'], 400);
    $data = readStore($pdo);
    $delChs = is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [];
    $chs = mergeById(is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [], [$ch], $delChs);
    writeStoreKeys($pdo, ['chatChannels' => $chs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'channel' => $ch]);
}
if ($method === 'POST' && $path === '/api/chat/channels/delete') {
    $body = readJsonBody();
    $chId = (string)($body['channelId'] ?? ($body['id'] ?? ''));
    $data = readStore($pdo);
    $delChs = array_values(array_unique(array_merge(is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [], [$chId])));
    $chs = array_values(array_filter(is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [], fn($c) => is_array($c) && (string)($c['id'] ?? '') !== $chId));
    $msgs = array_values(array_filter(is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [], fn($m) => is_array($m) && (string)($m['channelId'] ?? '') !== $chId));
    writeStoreKeys($pdo, ['chatChannels' => $chs, 'chatMessages' => $msgs, 'deletedChatChannelIds' => $delChs, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true]);
}

// POST /api/chat/upload
if ($method === 'POST' && $path === '/api/chat/upload') {
    $body = readJsonBody();
    $fileName = (string)($body['fileName'] ?? '');
    $dataUrl = (string)($body['dataUrl'] ?? '');
    if ($fileName === '' || !str_contains($dataUrl, ';base64,')) {
        jsonOut(['error' => 'fileName and base64 dataUrl are required'], 400);
    }
    $parts = explode(';base64,', $dataUrl, 2);
    $decoded = base64_decode($parts[1] ?? '', true);
    if ($decoded === false) {
        jsonOut(['error' => 'Invalid base64 payload'], 400);
    }
    if (strlen($decoded) > 10 * 1024 * 1024) {
        jsonOut(['error' => 'حجم الملف يتجاوز الحد المسموح (10 ميجابايت)'], 413);
    }
    $allowedExts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'txt', 'mp3', 'wav', 'ogg', 'm4a', 'webm'];
    $ext = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
    if (!in_array($ext, $allowedExts, true)) {
        jsonOut(['error' => 'File type not allowed'], 400);
    }
    $uploadsDir = ensureUploadsDir($config);
    $safeName = time() . '-' . bin2hex(random_bytes(6)) . '.' . $ext;
    $targetPath = $uploadsDir . DIRECTORY_SEPARATOR . $safeName;
    file_put_contents($targetPath, $decoded);
    jsonOut([
        'success' => true,
        'url' => '/api/chat/uploads/' . $safeName,
        'fileName' => $safeName,
    ]);
}

// GET /api/chat/uploads/{filename}
if ($method === 'GET' && preg_match('#^/api/chat/uploads/([a-zA-Z0-9._-]+)$#', $path, $fm)) {
    $uploadsDir = realpath(ensureUploadsDir($config));
    $safeName = basename($fm[1]);
    $candidate = $uploadsDir ? realpath($uploadsDir . DIRECTORY_SEPARATOR . $safeName) : false;
    if (!$uploadsDir || !$candidate || !str_starts_with($candidate, $uploadsDir . DIRECTORY_SEPARATOR) || !is_file($candidate)) {
        jsonOut(['error' => 'File not found'], 404);
    }
    $mime = mime_content_type($candidate) ?: 'application/octet-stream';
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($candidate));
    readfile($candidate);
    exit;
}

// POST /api/data (smart non-destructive merge)
if ($method === 'POST' && $path === '/api/data') {
    $incoming = readJsonBody();
    if (empty($incoming)) jsonOut(['error' => 'Invalid payload'], 400);

    $current = readStore($pdo);
    $ts = nowIso();

    $currDelTasks = is_array($current['deletedTasks'] ?? null) ? $current['deletedTasks'] : [];
    $incDelTasks = is_array($incoming['deletedTasks'] ?? null) ? $incoming['deletedTasks'] : [];
    $mergedDelTasks = mergeById($currDelTasks, $incDelTasks);
    $delTaskIds = array_values(array_filter(array_map(fn($d) => is_array($d) ? (string)($d['id'] ?? '') : '', $mergedDelTasks)));

    $currTasks = is_array($current['tasks'] ?? null) ? $current['tasks'] : [];
    $incTasks = array_values(array_filter(
        is_array($incoming['tasks'] ?? null) ? $incoming['tasks'] : [],
        fn($t) => is_array($t) && !empty($t['id']) && !isDemoTaskId((string)$t['id'])
    ));
    $mergedTasks = mergeById($currTasks, $incTasks, $delTaskIds, true);

    $updates = [
        'tasks' => $mergedTasks,
        'deletedTasks' => $mergedDelTasks,
        'notifications' => mergeNotifications(
            is_array($current['notifications'] ?? null) ? $current['notifications'] : [],
            is_array($incoming['notifications'] ?? null) ? $incoming['notifications'] : []
        ),
        'updatedAt' => $ts,
        'tasksUpdatedAt' => $ts,
    ];

    $simpleKeys = [
        'team', 'emails', 'leads', 'deletedLeadIds', 'deals', 'meetings',
        'brandConfig', 'reports', 'activities', 'clientRenewals',
        'marketingBoards', 'deletedMarketingCardIds', 'deletedMarketingListIds',
        'seoTeamMemberIds', 'seoExcelTemplate', 'seoDailyEntries',
    ];
    foreach ($simpleKeys as $k) {
        if (array_key_exists($k, $incoming)) {
            $updates[$k] = $incoming[$k];
        }
    }
    if (is_array($incoming['attendanceRecords'] ?? null)) {
        $updates['attendanceRecords'] = mergeById(
            is_array($current['attendanceRecords'] ?? null) ? $current['attendanceRecords'] : [],
            $incoming['attendanceRecords']
        );
        $updates['attendanceUpdatedAt'] = $ts;
    }

    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'updatedAt' => $ts, 'tasksCount' => count($mergedTasks)]);
}

jsonOut(['error' => 'Endpoint not found', 'path' => $path], 404);
