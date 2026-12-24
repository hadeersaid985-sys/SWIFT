<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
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

function isOriginAllowed(string $origin, array $allowed): bool {
    if ($origin === '') return false;
    $normalizedOrigin = rtrim($origin, '/');
    foreach ($allowed as $entry) {
        if (!is_string($entry)) continue;
        $normEntry = rtrim(trim($entry), '/');
        if ($normEntry === '*' || $normEntry === $normalizedOrigin) {
            return true;
        }
    }
    // Always allow canonical production domains if allowed_origins was left minimal
    $canonical = [
        'https://tazkoraio.com',
        'https://www.tazkoraio.com',
    ];
    if (in_array($normalizedOrigin, $canonical, true)) {
        return true;
    }
    return false;
}

function applyCors(array $config): void {
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    $allowed = is_array($config['allowed_origins'] ?? null) ? $config['allowed_origins'] : [];
    if ($origin !== '' && isOriginAllowed($origin, $allowed)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, Cache-Control, Pragma');
        header('Access-Control-Max-Age: 86400');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonOut(array $payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    $encoded = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($encoded === false) {
        http_response_code(500);
        echo '{"error":"JSON serialization failed."}';
        exit;
    }
    echo $encoded;
    exit;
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
    $micro = sprintf('%03d', (int)floor((microtime(true) - floor(microtime(true))) * 1000));
    return gmdate('Y-m-d\TH:i:s') . '.' . $micro . 'Z';
}

function isoToMs(?string $value): int {
    if ($value === null || trim($value) === '') {
        return 0;
    }
    $raw = trim($value);
    if (is_numeric($raw)) {
        return (int)$raw;
    }
    // Preserve milliseconds from ISO-8601 strings (PHP strtotime truncates fractional seconds)
    if (preg_match('/^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:?\d{2})?$/i', $raw, $m)) {
        $tzPart = $m[3] ?? 'Z';
        $baseStr = str_replace(' ', 'T', $m[1]) . $tzPart;
        $ts = strtotime($baseStr);
        if ($ts === false) {
            return 0;
        }
        $frac = isset($m[2]) ? str_pad(substr($m[2], 0, 3), 3, '0', STR_PAD_RIGHT) : '000';
        return ($ts * 1000) + (int)$frac;
    }
    $ts = strtotime($raw);
    return $ts === false ? 0 : ($ts * 1000);
}

function isSameUserIdPhp(?string $idA, ?string $idB): bool {
    if (!$idA || !$idB) return false;
    if ($idA === $idB) return true;
    $a = mb_strtolower(trim($idA), 'UTF-8');
    $b = mb_strtolower(trim($idB), 'UTF-8');
    if ($a === $b) return true;

    static $aliases = [
        'user-mariam' => ['user-mariam', 'user-1793097751331', 'user-1793016396281', 'mariam', 'مريم'],
        'user-islam' => ['user-islam', 'user-1793025675186', 'user-1793016178916', 'islam', 'اسلام', 'إسلام'],
        'user-roaa' => ['user-roaa', 'user-1793016462810', 'roaa', 'رواء'],
        'user-eman' => ['user-eman', 'eman', 'eman ashraf', 'ايمان', 'إيمان'],
        'user-aya' => ['user-aya', 'user-1793016503819', 'aya', 'aya gaber', 'آية', 'ايه', 'آيه'],
        'user-yomna' => ['user-yomna', 'yomna', 'يمنى', 'يمنه'],
        'user-amira' => ['user-amira', 'amira', 'اميرة', 'أميرة', 'اميره'],
        'user-1' => ['user-1', 'user-admin', 'hadeer', 'hadeer said', 'هدير', 'هدير سعيد', 'admin'],
    ];

    foreach ($aliases as $list) {
        if (in_array($a, $list, true) && in_array($b, $list, true)) {
            return true;
        }
    }
    return false;
}

function isSelfChatMessagePhp(array $msg, array $channels = []): bool {
    if (!empty($msg['isSelfChat'])) return true;
    $channelId = isset($msg['channelId']) ? (string)$msg['channelId'] : '';
    $senderId = isset($msg['senderId']) ? (string)$msg['senderId'] : '';
    $recipientId = isset($msg['recipientId']) ? (string)$msg['recipientId'] : '';
    if ($channelId === '' && $senderId !== '' && $recipientId !== '' && isSameUserIdPhp($senderId, $recipientId)) {
        return true;
    }
    if ($channelId !== '' && str_starts_with($channelId, 'self-')) {
        return true;
    }
    if ($channelId !== '' && !empty($channels)) {
        foreach ($channels as $ch) {
            if (is_array($ch) && (string)($ch['id'] ?? '') === $channelId && !empty($ch['isSelfChat'])) {
                return true;
            }
        }
    }
    return false;
}

function appendTombstones($existing, array $ids, int $maxLen = 1000): array {
    $seen = [];
    $out = [];
    if (is_array($existing)) {
        foreach ($existing as $id) {
            $s = trim((string)$id);
            if ($s !== '' && !isset($seen[$s])) {
                $seen[$s] = true;
                $out[] = $s;
            }
        }
    }
    foreach ($ids as $id) {
        $s = trim((string)$id);
        if ($s !== '' && !isset($seen[$s])) {
            $seen[$s] = true;
            $out[] = $s;
        }
    }
    if (count($out) > $maxLen) {
        $out = array_slice($out, -$maxLen);
    }
    return $out;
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
        'chatUpdatedAt' => '',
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
    $encodedPairs = [];
    foreach ($updates as $key => $value) {
        $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($encoded === false) {
            jsonOut(['error' => 'Failed to encode store key: ' . (string)$key], 500);
        }
        $encodedPairs[(string)$key] = $encoded;
    }

    $pdo->beginTransaction();
    try {
        foreach ($encodedPairs as $key => $encoded) {
            $stmt->execute([
                ':k' => $key,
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
        $prevTs = isoToMs(isset($prev['updatedAt']) ? (string)$prev['updatedAt'] : null);
        $incTs = isoToMs(isset($item['updatedAt']) ? (string)$item['updatedAt'] : null);
        $merged = ($incTs >= $prevTs) ? array_merge($prev, $item) : array_merge($item, $prev);
        if ($preferCompleted) {
            $prevDone = ($prev['status'] ?? '') === 'completed' || !empty($prev['completedAt']);
            $incDone = ($item['status'] ?? '') === 'completed' || !empty($item['completedAt']);
            $explicitRevert = !empty($item['explicitStatusRevert']);
            if (($prevDone || $incDone) && !$explicitRevert) {
                $merged['status'] = 'completed';
                $merged['completedAt'] = $item['completedAt'] ?? ($prev['completedAt'] ?? gmdate('Y-m-d'));
                $merged['isTimerRunning'] = false;
                $merged['isTimerPaused'] = false;
                $merged['timerAccumulatedMs'] = 0;
                $merged['explicitStatusRevert'] = false;
                unset($merged['timerStartedAt'], $merged['timerLastResumedAt']);
            } elseif ($explicitRevert && (!$prevDone || $incTs === 0 || $incTs >= $prevTs)) {
                $incStatus = (string)($item['status'] ?? 'todo');
                $merged['status'] = ($incStatus !== '' && $incStatus !== 'completed') ? $incStatus : 'todo';
                unset($merged['completedAt'], $merged['timerStartedAt'], $merged['timerLastResumedAt']);
                $merged['isTimerRunning'] = false;
                $merged['isTimerPaused'] = false;
                $merged['timerAccumulatedMs'] = 0;
                $merged['explicitStatusRevert'] = true;
            }
        }
        $map[$id] = $merged;
    }
    return array_values($map);
}

function unionSubItemsById($first, $second): ?array {
    if (!is_array($first) && !is_array($second)) return null;
    $map = [];
    foreach (is_array($first) ? $first : [] as $item) {
        if (is_array($item) && !empty($item['id'])) {
            $map[(string)$item['id']] = $item;
        }
    }
    foreach (is_array($second) ? $second : [] as $item) {
        if (is_array($item) && !empty($item['id'])) {
            $id = (string)$item['id'];
            $map[$id] = isset($map[$id]) ? array_merge($map[$id], $item) : $item;
        }
    }
    return array_values($map);
}

function mergeTasksPhp(array $current, array $incoming, array $deletedIds = []): array {
    $delSet = array_flip(array_map('strval', $deletedIds));
    $map = [];
    foreach ($current as $t) {
        if (!is_array($t) || empty($t['id'])) continue;
        $id = (string)$t['id'];
        if (isset($delSet[$id]) || isDemoTaskId($id)) continue;
        $map[$id] = $t;
    }
    foreach ($incoming as $t) {
        if (!is_array($t) || empty($t['id'])) continue;
        $id = (string)$t['id'];
        if (isset($delSet[$id]) || isDemoTaskId($id)) continue;
        if (!isset($map[$id])) {
            $map[$id] = $t;
            continue;
        }
        $prev = $map[$id];
        $mergedList = mergeById([$prev], [$t], [], true);
        $merged = $mergedList[0] ?? $t;
        $logs = unionSubItemsById($prev['timeLogs'] ?? null, $t['timeLogs'] ?? null);
        if ($logs !== null) $merged['timeLogs'] = $logs;
        $comments = unionSubItemsById($prev['comments'] ?? null, $t['comments'] ?? null);
        if ($comments !== null) $merged['comments'] = $comments;
        $map[$id] = $merged;
    }
    return array_values($map);
}

function normalizeAttendanceMemberKey(array $rec): string {
    $mid = strtolower(trim((string)($rec['memberId'] ?? '')));
    if ($mid === 'user-1793097751331' || $mid === 'user-1793016396281' || $mid === 'mariam') {
        return 'user-mariam';
    }
    if ($mid === 'user-1793025675186' || $mid === 'user-1793016178916' || $mid === 'islam') {
        return 'user-islam';
    }
    if ($mid !== '') return $mid;
    $code = strtolower(trim((string)($rec['employeeCode'] ?? '')));
    if ($code !== '') return 'code:' . $code;
    $name = strtolower(trim((string)($rec['memberName'] ?? '')));
    return $name !== '' ? ('name:' . $name) : '';
}

function mergeAttendancePhp(array $current, array $incoming): array {
    $map = [];
    foreach (array_merge($current, $incoming) as $rec) {
        if (!is_array($rec)) continue;
        $date = trim((string)($rec['date'] ?? ''));
        $memberKey = normalizeAttendanceMemberKey($rec);
        $slot = ($date !== '' && $memberKey !== '') ? ($memberKey . '|' . $date) : (string)($rec['id'] ?? '');
        if ($slot === '') continue;

        if (!isset($map[$slot])) {
            $map[$slot] = $rec;
            continue;
        }
        $prev = $map[$slot];
        $prevTs = isoToMs(isset($prev['updatedAt']) ? (string)$prev['updatedAt'] : null);
        $incTs = isoToMs(isset($rec['updatedAt']) ? (string)$rec['updatedAt'] : null);
        $winner = ($incTs >= $prevTs) ? array_merge($prev, $rec) : array_merge($rec, $prev);
        if (!empty($rec['clearCheckOutTime']) && $incTs >= $prevTs) {
            unset($winner['checkOutTime'], $winner['clearCheckOutTime']);
        }
        $map[$slot] = $winner;
    }
    return array_values($map);
}

function mergeChatChannelsPhp(array $base, array $incoming, array $deletedIds = []): array {
    $delSet = array_flip(array_map('strval', $deletedIds));
    $map = [];
    foreach ($base as $c) {
        if (!is_array($c) || empty($c['id'])) continue;
        $id = (string)$c['id'];
        if (isset($delSet[$id])) continue;
        $map[$id] = $c;
    }
    foreach ($incoming as $c) {
        if (!is_array($c) || empty($c['id'])) continue;
        $id = (string)$c['id'];
        if (isset($delSet[$id])) continue;
        if (!isset($map[$id])) {
            $map[$id] = $c;
            continue;
        }
        $prev = $map[$id];
        $prevTs = isoToMs((string)($prev['updatedAt'] ?? ($prev['createdAt'] ?? '')));
        $nextTs = isoToMs((string)($c['updatedAt'] ?? ($c['createdAt'] ?? '')));
        $map[$id] = ($nextTs >= $prevTs) ? array_merge($prev, $c) : array_merge($c, $prev);
    }
    return array_values($map);
}

function mergeChatMessagesPhp(array $base, array $incoming, array $deletedIds = []): array {
    $delSet = array_flip(array_map('strval', $deletedIds));
    $map = [];
    foreach ($base as $m) {
        if (!is_array($m) || empty($m['id'])) continue;
        $id = (string)$m['id'];
        if (isset($delSet[$id])) continue;
        $map[$id] = $m;
    }
    foreach ($incoming as $m) {
        if (!is_array($m) || empty($m['id'])) continue;
        $id = (string)$m['id'];
        if (isset($delSet[$id])) continue;
        if (!isset($map[$id])) {
            $map[$id] = $m;
            continue;
        }
        $prev = $map[$id];
        $senderId = (string)($prev['senderId'] ?? ($m['senderId'] ?? ''));

        // Union readBy with alias deduplication so read receipts never regress
        $mergedReadBy = [];
        $rawReaders = array_merge(
            is_array($prev['readBy'] ?? null) ? $prev['readBy'] : [],
            is_array($m['readBy'] ?? null) ? $m['readBy'] : []
        );
        foreach ($rawReaders as $rid) {
            $rStr = (string)$rid;
            if ($rStr === '') continue;
            $exists = false;
            foreach ($mergedReadBy as $existingRid) {
                if (isSameUserIdPhp($existingRid, $rStr)) {
                    $exists = true;
                    break;
                }
            }
            if (!$exists) {
                $mergedReadBy[] = $rStr;
            }
        }
        if ($senderId !== '') {
            $hasSender = false;
            foreach ($mergedReadBy as $existingRid) {
                if (isSameUserIdPhp($existingRid, $senderId)) {
                    $hasSender = true;
                    break;
                }
            }
            if (!$hasSender) {
                array_unshift($mergedReadBy, $senderId);
            }
        }

        $mergedDetails = array_merge(
            is_array($prev['readByDetails'] ?? null) ? $prev['readByDetails'] : [],
            is_array($m['readByDetails'] ?? null) ? $m['readByDetails'] : []
        );

        $hasOtherReader = false;
        foreach ($mergedReadBy as $rid) {
            if ($senderId !== '' && !isSameUserIdPhp($rid, $senderId)) {
                $hasOtherReader = true;
                break;
            }
        }
        if (!$hasOtherReader) {
            foreach (array_keys($mergedDetails) as $dk) {
                if ($senderId !== '' && !isSameUserIdPhp((string)$dk, $senderId)) {
                    $hasOtherReader = true;
                    break;
                }
            }
        }

        $isRead =
            (($prev['status'] ?? '') === 'read') ||
            (($m['status'] ?? '') === 'read') ||
            $hasOtherReader;

        $prevEditTs = isoToMs((string)($prev['editedAt'] ?? ($prev['updatedAt'] ?? '')));
        $nextEditTs = isoToMs((string)($m['editedAt'] ?? ($m['updatedAt'] ?? '')));
        $winner = ($prevEditTs > $nextEditTs) ? array_merge($m, $prev) : array_merge($prev, $m);

        $anyEdited = !empty($prev['isEdited']) || !empty($m['isEdited']);
        $latestEditedAt = null;
        if (!empty($prev['editedAt']) && !empty($m['editedAt'])) {
            $latestEditedAt = (isoToMs((string)$m['editedAt']) >= isoToMs((string)$prev['editedAt']))
                ? (string)$m['editedAt']
                : (string)$prev['editedAt'];
        } else {
            $latestEditedAt = $m['editedAt'] ?? ($prev['editedAt'] ?? null);
        }

        $merged = $winner;
        if ($senderId !== '') {
            $merged['senderId'] = $senderId;
        }
        if ($anyEdited) {
            $merged['isEdited'] = true;
        }
        if ($latestEditedAt !== null && $latestEditedAt !== '') {
            $merged['editedAt'] = $latestEditedAt;
        }
        $merged['readBy'] = $mergedReadBy;
        $merged['readByDetails'] = $mergedDetails;
        $merged['status'] = $isRead ? 'read' : (string)($winner['status'] ?? 'sent');
        $readAtVal = $prev['readAt'] ?? ($m['readAt'] ?? null);
        if ($readAtVal !== null && $readAtVal !== '') {
            $merged['readAt'] = $readAtVal;
        }
        $map[$id] = $merged;
    }

    $result = array_values($map);
    usort($result, function ($a, $b) {
        return isoToMs((string)($a['timestamp'] ?? '')) <=> isoToMs((string)($b['timestamp'] ?? ''));
    });
    return $result;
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

function getAllowedChatExts(): array {
    return [
        'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp',
        'pdf', 'txt', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx',
        'zip', 'rar',
        'mp3', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'mp4', 'mov',
    ];
}

function buildSafeUploadName(string $origName): array {
    $allowedExts = getAllowedChatExts();
    $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
    $safeExt = in_array($ext, $allowedExts, true) ? $ext : 'bin';
    $safeName = time() . '-' . bin2hex(random_bytes(6)) . '.' . $safeExt;
    $safeOrigName = substr((string)preg_replace('/[^\w.\-\x{0600}-\x{06FF} ]+/u', '_', $origName), 0, 120);
    return ['safeName' => $safeName, 'safeOrigName' => $safeOrigName ?: $safeName, 'ext' => $ext];
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$path = getRequestPath();

// Public health endpoint
if ($method === 'GET' && $path === '/api/health') {
    $pdo = getDb($config);
    $pdo->query('SELECT 1');
    jsonOut([
        'status' => 'ok',
        'engine' => 'hostinger-php-mysql',
        'sseSupported' => false,
        'timestamp' => nowIso(),
    ]);
}

// Lightweight SSE endpoint for shared hosting — explicitly reports sseSupported: false so clients switch to versioned polling without reconnect storms
if ($method === 'GET' && $path === '/api/live-sync') {
    header('Content-Type: text/event-stream; charset=utf-8');
    header('X-Accel-Buffering: no');
    echo "retry: 30000\n";
    echo 'data: ' . json_encode([
        'type' => 'CONNECTED',
        'engine' => 'hostinger-php-mysql',
        'sseSupported' => false,
        'timestamp' => nowIso(),
    ]) . "\n\n";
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

// GET /api/data (strip secret hashes & audit logs)
if ($method === 'GET' && $path === '/api/data') {
    $data = readStore($pdo);
    unset($data['financePinHash'], $data['adminAuditLogs']);
    $data['engine'] = 'hostinger-php-mysql';
    $data['sseSupported'] = false;
    jsonOut($data);
}

// GET /api/tasks
if ($method === 'GET' && $path === '/api/tasks') {
    $data = readStore($pdo);
    $version = (string)(!empty($data['tasksUpdatedAt']) ? $data['tasksUpdatedAt'] : ($data['updatedAt'] ?? ''));
    $since = isset($_GET['since']) ? trim((string)$_GET['since']) : '';
    if ($since !== '' && $version !== '' && $since === $version) {
        jsonOut([
            'unchanged' => true,
            'engine' => 'hostinger-php-mysql',
            'sseSupported' => false,
            'updatedAt' => $data['updatedAt'] ?? '',
            'tasksUpdatedAt' => $version,
        ]);
    }
    jsonOut([
        'engine' => 'hostinger-php-mysql',
        'sseSupported' => false,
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
    $tasks = mergeTasksPhp(is_array($data['tasks'] ?? null) ? $data['tasks'] : [], [$task], []);
    $savedTask = $task;
    foreach ($tasks as $item) {
        if (is_array($item) && (string)($item['id'] ?? '') === $taskId) {
            $savedTask = $item;
            break;
        }
    }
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
    jsonOut(['success' => true, 'task' => $savedTask, 'tasksUpdatedAt' => $ts, 'tasksCount' => count($tasks)]);
}

// POST /api/tasks/delete or DELETE /api/tasks/{id}
if (
    ($method === 'POST' && $path === '/api/tasks/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/tasks/([^/]+)$#', $path, $dm))
) {
    $body = readJsonBody();
    $taskId = urldecode((string)($dm[1] ?? ($body['taskId'] ?? ($body['id'] ?? ''))));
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
        $tasks = mergeTasksPhp($tasks, [$restored], []);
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
    $version = (string)(!empty($data['attendanceUpdatedAt']) ? $data['attendanceUpdatedAt'] : ($data['updatedAt'] ?? ''));
    $since = isset($_GET['since']) ? trim((string)$_GET['since']) : '';
    if ($since !== '' && $version !== '' && $since === $version) {
        jsonOut(['unchanged' => true, 'attendanceUpdatedAt' => $version, 'updatedAt' => $data['updatedAt'] ?? '']);
    }
    jsonOut([
        'attendanceRecords' => $data['attendanceRecords'] ?? [],
        'attendanceUpdatedAt' => $version,
        'updatedAt' => $data['updatedAt'] ?? '',
    ]);
}
if ($method === 'POST' && $path === '/api/attendance') {
    $body = readJsonBody();
    $incoming = is_array($body['records'] ?? null) ? $body['records'] : (is_array($body['record'] ?? null) ? [$body['record']] : []);
    if (empty($incoming)) jsonOut(['error' => 'record or records required'], 400);
    $data = readStore($pdo);
    $ts = nowIso();
    foreach ($incoming as &$r) {
        if (is_array($r)) {
            $r['updatedAt'] = $r['updatedAt'] ?? $ts;
            if (empty($r['id'])) {
                $r['id'] = 'att-' . time() . '-' . bin2hex(random_bytes(2));
            }
        }
    }
    unset($r);
    $merged = mergeAttendancePhp(is_array($data['attendanceRecords'] ?? null) ? $data['attendanceRecords'] : [], $incoming);
    writeStoreKeys($pdo, [
        'attendanceRecords' => $merged,
        'attendanceUpdatedAt' => $ts,
        'tasksUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'attendanceRecords' => $merged, 'attendanceUpdatedAt' => $ts, 'updatedAt' => $ts]);
}
if ($method === 'DELETE' && preg_match('#^/api/attendance/([^/]+)$#', $path, $am)) {
    $id = urldecode($am[1]);
    $data = readStore($pdo);
    $ts = nowIso();
    $filtered = array_values(array_filter(
        is_array($data['attendanceRecords'] ?? null) ? $data['attendanceRecords'] : [],
        fn($r) => is_array($r) && (string)($r['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['attendanceRecords' => $filtered, 'attendanceUpdatedAt' => $ts, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'attendanceRecords' => $filtered, 'attendanceUpdatedAt' => $ts]);
}

// Generic simple collections: renewals, leads, meetings
if ($method === 'GET' && $path === '/api/renewals') {
    $data = readStore($pdo);
    jsonOut(['clientRenewals' => $data['clientRenewals'] ?? [], 'updatedAt' => $data['updatedAt'] ?? '']);
}
if ($method === 'POST' && $path === '/api/renewals') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $ts = nowIso();
    $list = is_array($body['clientRenewals'] ?? null)
        ? $body['clientRenewals']
        : mergeById(is_array($data['clientRenewals'] ?? null) ? $data['clientRenewals'] : [], is_array($body['renewal'] ?? null) ? [$body['renewal']] : []);
    writeStoreKeys($pdo, ['clientRenewals' => $list, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'clientRenewals' => $list, 'updatedAt' => $ts]);
}
if ($method === 'POST' && $path === '/api/renewals/delete') {
    $body = readJsonBody();
    $id = (string)($body['renewalId'] ?? ($body['id'] ?? ''));
    $data = readStore($pdo);
    $ts = nowIso();
    $list = array_values(array_filter(
        is_array($data['clientRenewals'] ?? null) ? $data['clientRenewals'] : [],
        fn($r) => is_array($r) && (string)($r['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['clientRenewals' => $list, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'clientRenewals' => $list, 'updatedAt' => $ts]);
}

if ($method === 'GET' && $path === '/api/leads') {
    $data = readStore($pdo);
    jsonOut(['leads' => $data['leads'] ?? [], 'deletedLeadIds' => $data['deletedLeadIds'] ?? [], 'updatedAt' => $data['updatedAt'] ?? '']);
}
if ($method === 'POST' && $path === '/api/leads') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $ts = nowIso();
    $delIds = is_array($data['deletedLeadIds'] ?? null) ? $data['deletedLeadIds'] : [];
    if (is_array($body['lead'] ?? null) && !empty($body['lead']['id'])) {
        $lid = (string)$body['lead']['id'];
        $delIds = array_values(array_filter($delIds, fn($x) => (string)$x !== $lid));
        $body['lead']['updatedAt'] = $body['lead']['updatedAt'] ?? $ts;
    }
    $list = is_array($body['leads'] ?? null)
        ? array_values(array_filter($body['leads'], fn($l) => is_array($l) && !empty($l['id']) && !in_array((string)$l['id'], $delIds, true)))
        : mergeById(is_array($data['leads'] ?? null) ? $data['leads'] : [], is_array($body['lead'] ?? null) ? [$body['lead']] : [], $delIds);
    $updates = ['leads' => $list, 'deletedLeadIds' => $delIds, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts];
    if (!empty($body['notifications']) && is_array($body['notifications'])) {
        $updates['notifications'] = mergeNotifications(is_array($data['notifications'] ?? null) ? $data['notifications'] : [], $body['notifications']);
    }
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'leads' => $list, 'deletedLeadIds' => $delIds, 'updatedAt' => $ts]);
}
if (
    ($method === 'POST' && $path === '/api/leads/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/leads/([^/]+)$#', $path, $lm))
) {
    $body = readJsonBody();
    $id = urldecode((string)($lm[1] ?? ($body['leadId'] ?? ($body['id'] ?? ''))));
    $data = readStore($pdo);
    $ts = nowIso();
    $delIds = appendTombstones($data['deletedLeadIds'] ?? [], [$id], 1000);
    $delSet = array_flip($delIds);
    $list = array_values(array_filter(
        is_array($data['leads'] ?? null) ? $data['leads'] : [],
        fn($l) => is_array($l) && !isset($delSet[(string)($l['id'] ?? '')])
    ));
    writeStoreKeys($pdo, ['leads' => $list, 'deletedLeadIds' => $delIds, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'leads' => $list, 'deletedLeadIds' => $delIds, 'updatedAt' => $ts]);
}

if ($method === 'GET' && $path === '/api/meetings') {
    $data = readStore($pdo);
    jsonOut(['meetings' => $data['meetings'] ?? [], 'updatedAt' => $data['updatedAt'] ?? '']);
}
if ($method === 'POST' && $path === '/api/meetings') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $ts = nowIso();
    if (is_array($body['meeting'] ?? null)) {
        $body['meeting']['updatedAt'] = $body['meeting']['updatedAt'] ?? $ts;
    }
    $list = is_array($body['meetings'] ?? null)
        ? $body['meetings']
        : mergeById(is_array($data['meetings'] ?? null) ? $data['meetings'] : [], is_array($body['meeting'] ?? null) ? [$body['meeting']] : []);
    $updates = ['meetings' => $list, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts];
    if (!empty($body['notifications']) && is_array($body['notifications'])) {
        $updates['notifications'] = mergeNotifications(is_array($data['notifications'] ?? null) ? $data['notifications'] : [], $body['notifications']);
    }
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'meetings' => $list, 'updatedAt' => $ts]);
}
if (
    ($method === 'POST' && $path === '/api/meetings/delete') ||
    ($method === 'DELETE' && preg_match('#^/api/meetings/([^/]+)$#', $path, $mm))
) {
    $body = readJsonBody();
    $id = urldecode((string)($mm[1] ?? ($body['meetingId'] ?? ($body['id'] ?? ''))));
    $data = readStore($pdo);
    $ts = nowIso();
    $list = array_values(array_filter(
        is_array($data['meetings'] ?? null) ? $data['meetings'] : [],
        fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['meetings' => $list, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'meetings' => $list, 'updatedAt' => $ts]);
}

// Marketing deletions
if ($method === 'POST' && $path === '/api/marketing/delete-card') {
    $body = readJsonBody();
    $cardId = (string)($body['cardId'] ?? '');
    $data = readStore($pdo);
    $del = appendTombstones($data['deletedMarketingCardIds'] ?? [], [$cardId], 1000);
    writeStoreKeys($pdo, ['deletedMarketingCardIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'deletedMarketingCardIds' => $del]);
}
if ($method === 'POST' && $path === '/api/marketing/delete-list') {
    $body = readJsonBody();
    $listId = (string)($body['listId'] ?? '');
    $data = readStore($pdo);
    $del = appendTombstones($data['deletedMarketingListIds'] ?? [], [$listId], 1000);
    writeStoreKeys($pdo, ['deletedMarketingListIds' => $del, 'updatedAt' => nowIso()]);
    jsonOut(['success' => true, 'deletedMarketingListIds' => $del]);
}

// Team / Profile
if ($method === 'DELETE' && preg_match('#^/api/team/([^/]+)$#', $path, $tm)) {
    $id = urldecode($tm[1]);
    $data = readStore($pdo);
    $ts = nowIso();
    $del = appendTombstones($data['deletedTeamMemberIds'] ?? [], [$id], 500);
    $team = array_values(array_filter(
        is_array($data['team'] ?? null) ? $data['team'] : [],
        fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $id
    ));
    writeStoreKeys($pdo, ['team' => $team, 'deletedTeamMemberIds' => $del, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'team' => $team]);
}
if ($method === 'POST' && $path === '/api/profile') {
    $body = readJsonBody();
    $member = $body['member'] ?? ($body['user'] ?? null);
    $data = readStore($pdo);
    $ts = nowIso();
    $team = is_array($data['team'] ?? null) ? $data['team'] : [];
    if (is_array($member) && !empty($member['id'])) {
        $member['updatedAt'] = $member['updatedAt'] ?? $ts;
        $team = mergeById($team, [$member]);
    } elseif (!empty($body['updates']) && is_array($body['updates'])) {
        $memberId = (string)($body['memberId'] ?? '');
        $username = strtolower(trim((string)($body['username'] ?? '')));
        foreach ($team as &$m) {
            if (!is_array($m)) continue;
            $matchId = $memberId !== '' && (string)($m['id'] ?? '') === $memberId;
            $matchUser = $username !== '' && strtolower(trim((string)($m['username'] ?? ''))) === $username;
            if ($matchId || $matchUser) {
                $m = array_merge($m, $body['updates'], ['updatedAt' => $ts]);
                break;
            }
        }
        unset($m);
    } else {
        jsonOut(['error' => 'member id or updates required'], 400);
    }
    writeStoreKeys($pdo, ['team' => $team, 'tasksUpdatedAt' => $ts, 'updatedAt' => $ts]);
    jsonOut(['success' => true, 'team' => $team]);
}

// SEO reports
if ($method === 'GET' && $path === '/api/seo-reports') {
    $data = readStore($pdo);
    jsonOut([
        'seoTeamMemberIds' => $data['seoTeamMemberIds'] ?? [],
        'seoExcelTemplate' => $data['seoExcelTemplate'] ?? null,
        'seoDailyEntries' => $data['seoDailyEntries'] ?? [],
        'updatedAt' => $data['updatedAt'] ?? '',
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

// ==================== CHAT API (Full Parity with Node/Express server.ts) ====================

if ($method === 'GET' && $path === '/api/chat') {
    $data = readStore($pdo);
    $version = (string)(!empty($data['chatUpdatedAt']) ? $data['chatUpdatedAt'] : ($data['updatedAt'] ?? ''));
    $since = isset($_GET['since']) ? trim((string)$_GET['since']) : '';
    if ($since !== '' && $version !== '' && $since === $version) {
        jsonOut([
            'unchanged' => true,
            'engine' => 'hostinger-php-mysql',
            'sseSupported' => false,
            'chatUpdatedAt' => $version,
            'updatedAt' => $data['updatedAt'] ?? '',
        ]);
    }
    jsonOut([
        'engine' => 'hostinger-php-mysql',
        'sseSupported' => false,
        'messages' => is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [],
        'channels' => is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [],
        'deletedMessageIds' => is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [],
        'deletedChannelIds' => is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [],
        'chatUpdatedAt' => $version,
        'updatedAt' => $data['updatedAt'] ?? '',
    ]);
}

if ($method === 'POST' && $path === '/api/chat/sync') {
    $body = readJsonBody();
    $data = readStore($pdo);
    $delMsgs = is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [];
    $delChs = is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [];
    $delMsgSet = array_flip(array_map('strval', $delMsgs));
    $delChSet = array_flip(array_map('strval', $delChs));

    $prevMsgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $prevChs = is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [];
    $prevMsgIds = [];
    foreach ($prevMsgs as $pm) {
        if (is_array($pm) && !empty($pm['id'])) $prevMsgIds[(string)$pm['id']] = true;
    }
    $prevChIds = [];
    foreach ($prevChs as $pc) {
        if (is_array($pc) && !empty($pc['id'])) $prevChIds[(string)$pc['id']] = true;
    }

    $incomingMsgs = array_values(array_filter(
        is_array($body['messages'] ?? null) ? $body['messages'] : [],
        function ($m) use ($delMsgSet) {
            if (!is_array($m) || empty($m['id'])) return false;
            $id = (string)$m['id'];
            if (isset($delMsgSet[$id])) return false;
            return !empty($m['text']) || (is_array($m['attachments'] ?? null) && count($m['attachments']) > 0);
        }
    ));
    $incomingChs = array_values(array_filter(
        is_array($body['channels'] ?? null) ? $body['channels'] : [],
        function ($c) use ($delChSet) {
            if (!is_array($c) || empty($c['id']) || empty($c['name'])) return false;
            return !isset($delChSet[(string)$c['id']]);
        }
    ));

    $mergedMsgs = mergeChatMessagesPhp($prevMsgs, $incomingMsgs, $delMsgs);
    $mergedChs = mergeChatChannelsPhp($prevChs, $incomingChs, $delChs);

    $addedMsgs = 0;
    foreach ($mergedMsgs as $mm) {
        if (is_array($mm) && !empty($mm['id']) && !isset($prevMsgIds[(string)$mm['id']])) $addedMsgs++;
    }
    $addedChs = 0;
    foreach ($mergedChs as $mc) {
        if (is_array($mc) && !empty($mc['id']) && !isset($prevChIds[(string)$mc['id']])) $addedChs++;
    }

    $changed =
        $addedMsgs > 0 ||
        $addedChs > 0 ||
        json_encode($prevMsgs) !== json_encode($mergedMsgs) ||
        json_encode($prevChs) !== json_encode($mergedChs);

    $version = (string)(!empty($data['chatUpdatedAt']) ? $data['chatUpdatedAt'] : ($data['updatedAt'] ?? ''));
    if ($changed) {
        $version = nowIso();
        writeStoreKeys($pdo, [
            'chatMessages' => $mergedMsgs,
            'chatChannels' => $mergedChs,
            'chatUpdatedAt' => $version,
            'updatedAt' => $version,
        ]);
    }

    jsonOut([
        'success' => true,
        'addedMessages' => $addedMsgs,
        'addedChannels' => $addedChs,
        'messages' => $mergedMsgs,
        'channels' => $mergedChs,
        'deletedMessageIds' => $delMsgs,
        'deletedChannelIds' => $delChs,
        'chatUpdatedAt' => $version,
        'updatedAt' => $version,
    ]);
}

if ($method === 'POST' && $path === '/api/chat') {
    $body = readJsonBody();
    $msg = $body['message'] ?? $body;
    if (
        !is_array($msg) ||
        empty($msg['id']) ||
        (empty($msg['text']) && (!is_array($msg['attachments'] ?? null) || count($msg['attachments']) === 0))
    ) {
        jsonOut(['error' => 'Valid chat message required'], 400);
    }

    $data = readStore($pdo);
    $ts = nowIso();
    $msgId = (string)$msg['id'];
    $channels = is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [];
    $isSelf = isSelfChatMessagePhp($msg, $channels);
    $msg['status'] = $isSelf ? 'read' : (string)($msg['status'] ?? 'sent');
    $msg['updatedAt'] = $msg['updatedAt'] ?? $ts;
    if (!is_array($msg['readBy'] ?? null) || count($msg['readBy']) === 0) {
        $msg['readBy'] = !empty($msg['senderId']) ? [(string)$msg['senderId']] : [];
    }

    // If explicitly re-sending a message ID, clear it from tombstones
    $delMsgs = array_values(array_filter(
        is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : [],
        fn($id) => (string)$id !== $msgId
    ));

    $prevMsgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $mergedMsgs = mergeChatMessagesPhp($prevMsgs, [$msg], $delMsgs);

    $savedMessage = $msg;
    foreach ($mergedMsgs as $item) {
        if (is_array($item) && (string)($item['id'] ?? '') === $msgId) {
            if ($isSelf) $item['status'] = 'read';
            $savedMessage = $item;
            break;
        }
    }

    writeStoreKeys($pdo, [
        'chatMessages' => $mergedMsgs,
        'deletedChatMessageIds' => $delMsgs,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut([
        'success' => true,
        'message' => $savedMessage,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
}

if ($method === 'POST' && $path === '/api/chat/read') {
    $body = readJsonBody();
    $readerId = trim((string)($body['readerId'] ?? ''));
    $targetId = trim((string)($body['targetId'] ?? ''));
    $channelId = isset($body['channelId']) ? trim((string)$body['channelId']) : '';
    if ($readerId === '' || ($targetId === '' && $channelId === '' && empty($body['messageIds']))) {
        jsonOut(['error' => 'readerId and targetId are required'], 400);
    }

    $explicitIds = is_array($body['messageIds'] ?? null)
        ? array_flip(array_filter(array_map('strval', $body['messageIds'])))
        : [];

    $data = readStore($pdo);
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $updatedIds = [];
    $readAt = nowIso();

    foreach ($msgs as &$m) {
        if (!is_array($m) || empty($m['id'])) continue;
        $mid = (string)$m['id'];
        $msgChannelId = (string)($m['channelId'] ?? '');
        $msgSenderId = (string)($m['senderId'] ?? '');
        $msgRecipientId = (string)($m['recipientId'] ?? '');

        $matchedExplicit = isset($explicitIds[$mid]);
        $matchesTarget = false;
        if ($channelId !== '' || ($msgChannelId !== '' && $msgChannelId === $targetId)) {
            $targetChan = $channelId !== '' ? $channelId : $targetId;
            $matchesTarget = ($msgChannelId === $targetChan) && !isSameUserIdPhp($msgSenderId, $readerId);
        } elseif ($msgChannelId === '' && $targetId !== '') {
            $matchesTarget = isSameUserIdPhp($msgSenderId, $targetId) && isSameUserIdPhp($msgRecipientId, $readerId);
        }

        if (!$matchesTarget && !$matchedExplicit) continue;
        if ($msgSenderId !== '' && isSameUserIdPhp($msgSenderId, $readerId)) continue;

        $readBy = is_array($m['readBy'] ?? null) ? array_values($m['readBy']) : ($msgSenderId !== '' ? [$msgSenderId] : []);
        if ($msgSenderId !== '') {
            $hasSender = false;
            foreach ($readBy as $u) {
                if (isSameUserIdPhp((string)$u, $msgSenderId)) {
                    $hasSender = true;
                    break;
                }
            }
            if (!$hasSender) array_unshift($readBy, $msgSenderId);
        }

        $alreadyRead = false;
        foreach ($readBy as $u) {
            if (isSameUserIdPhp((string)$u, $readerId)) {
                $alreadyRead = true;
                break;
            }
        }
        $needsStatusRepair = (($m['status'] ?? '') !== 'read');

        if (!$alreadyRead || $needsStatusRepair) {
            if (!$alreadyRead) {
                $readBy[] = $readerId;
                $details = is_array($m['readByDetails'] ?? null) ? $m['readByDetails'] : [];
                $details[$readerId] = $readAt;
                $m['readByDetails'] = $details;
            }
            $m['readBy'] = $readBy;
            $m['status'] = 'read';
            $m['readAt'] = $m['readAt'] ?? $readAt;
            $m['updatedAt'] = $readAt;
            $updatedIds[] = $mid;
        }
    }
    unset($m);

    if (count($updatedIds) > 0) {
        writeStoreKeys($pdo, [
            'chatMessages' => $msgs,
            'chatUpdatedAt' => $readAt,
            'updatedAt' => $readAt,
        ]);
    }

    jsonOut([
        'success' => true,
        'updatedCount' => count($updatedIds),
        'updatedIds' => $updatedIds,
        'readAt' => $readAt,
        'chatUpdatedAt' => count($updatedIds) > 0 ? $readAt : (string)(!empty($data['chatUpdatedAt']) ? $data['chatUpdatedAt'] : ($data['updatedAt'] ?? '')),
    ]);
}

if ($method === 'POST' && $path === '/api/chat/reaction') {
    $body = readJsonBody();
    $msgId = (string)($body['messageId'] ?? '');
    $reactions = $body['reactions'] ?? null;
    if ($msgId === '') jsonOut(['error' => 'messageId required'], 400);
    $data = readStore($pdo);
    $ts = nowIso();
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $found = false;
    foreach ($msgs as &$m) {
        if (is_array($m) && (string)($m['id'] ?? '') === $msgId && is_array($reactions)) {
            $m['reactions'] = $reactions;
            $m['updatedAt'] = $ts;
            $found = true;
            break;
        }
    }
    unset($m);
    if ($found) {
        writeStoreKeys($pdo, ['chatMessages' => $msgs, 'chatUpdatedAt' => $ts, 'updatedAt' => $ts]);
    }
    jsonOut(['success' => true, 'messageId' => $msgId, 'reactions' => $reactions, 'chatUpdatedAt' => $ts]);
}

if ($method === 'POST' && $path === '/api/chat/edit') {
    $body = readJsonBody();
    $msgId = trim((string)($body['messageId'] ?? ''));
    $newText = trim((string)($body['text'] ?? ''));
    $editorId = trim((string)($body['editorId'] ?? ''));
    if ($msgId === '' || $newText === '') {
        jsonOut(['error' => 'messageId and text are required'], 400);
    }

    $data = readStore($pdo);
    $ts = nowIso();
    $msgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $editedMsg = null;
    $foundIdx = -1;
    foreach ($msgs as $idx => $m) {
        if (is_array($m) && (string)($m['id'] ?? '') === $msgId) {
            $foundIdx = $idx;
            break;
        }
    }
    if ($foundIdx < 0) {
        jsonOut(['error' => 'Message not found'], 404);
    }
    if ($editorId !== '' && !isSameUserIdPhp((string)($msgs[$foundIdx]['senderId'] ?? ''), $editorId)) {
        jsonOut(['error' => 'Only the message sender can edit this message'], 403);
    }

    $msgs[$foundIdx]['text'] = $newText;
    $msgs[$foundIdx]['isEdited'] = true;
    $msgs[$foundIdx]['editedAt'] = $ts;
    $msgs[$foundIdx]['updatedAt'] = $ts;
    $editedMsg = $msgs[$foundIdx];

    writeStoreKeys($pdo, [
        'chatMessages' => $msgs,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'message' => $editedMsg, 'chatUpdatedAt' => $ts]);
}

if ($method === 'POST' && $path === '/api/chat/delete') {
    $body = readJsonBody();
    $msgId = (string)($body['messageId'] ?? ($body['id'] ?? ''));
    if ($msgId === '') jsonOut(['error' => 'messageId required'], 400);
    $data = readStore($pdo);
    $ts = nowIso();
    $del = appendTombstones($data['deletedChatMessageIds'] ?? [], [$msgId], 1000);
    $msgs = array_values(array_filter(
        is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [],
        fn($m) => is_array($m) && (string)($m['id'] ?? '') !== $msgId
    ));
    writeStoreKeys($pdo, [
        'chatMessages' => $msgs,
        'deletedChatMessageIds' => $del,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'messageId' => $msgId, 'chatUpdatedAt' => $ts]);
}

if ($method === 'POST' && $path === '/api/chat/clear') {
    $body = readJsonBody();
    $channelId = isset($body['channelId']) ? trim((string)$body['channelId']) : '';
    $directPairKey = isset($body['directPairKey']) ? trim((string)$body['directPairKey']) : '';
    $data = readStore($pdo);
    $ts = nowIso();
    $prevMsgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $channels = is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [];

    if ($channelId !== '') {
        $kept = array_values(array_filter(
            $prevMsgs,
            fn($m) => is_array($m) && (string)($m['channelId'] ?? '') !== $channelId
        ));
    } elseif ($directPairKey !== '' && str_contains($directPairKey, '__')) {
        [$id1, $id2] = explode('__', $directPairKey, 2);
        $kept = array_values(array_filter($prevMsgs, function ($m) use ($id1, $id2) {
            if (!is_array($m)) return false;
            if (!empty($m['channelId'])) return true;
            $s = (string)($m['senderId'] ?? '');
            $r = (string)($m['recipientId'] ?? '');
            $matchesPair =
                (isSameUserIdPhp($s, $id1) && isSameUserIdPhp($r, $id2)) ||
                (isSameUserIdPhp($s, $id2) && isSameUserIdPhp($r, $id1));
            return !$matchesPair;
        }));
    } else {
        // Global clear preserves personal self-chats
        $kept = array_values(array_filter(
            $prevMsgs,
            fn($m) => is_array($m) && isSelfChatMessagePhp($m, $channels)
        ));
    }

    $keptIds = [];
    foreach ($kept as $km) {
        if (is_array($km) && !empty($km['id'])) $keptIds[(string)$km['id']] = true;
    }
    $removedIds = [];
    foreach ($prevMsgs as $pm) {
        if (is_array($pm) && !empty($pm['id']) && !isset($keptIds[(string)$pm['id']])) {
            $removedIds[] = (string)$pm['id'];
        }
    }

    $delMsgs = !empty($removedIds)
        ? appendTombstones($data['deletedChatMessageIds'] ?? [], $removedIds, 1000)
        : (is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : []);

    writeStoreKeys($pdo, [
        'chatMessages' => $kept,
        'deletedChatMessageIds' => $delMsgs,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'removedCount' => count($removedIds), 'chatUpdatedAt' => $ts]);
}

if ($method === 'POST' && $path === '/api/chat/channels') {
    $body = readJsonBody();
    $ch = $body['channel'] ?? $body;
    if (!is_array($ch) || empty($ch['id']) || empty($ch['name'])) {
        jsonOut(['error' => 'Valid channel with id and name is required'], 400);
    }
    $data = readStore($pdo);
    $ts = nowIso();
    $chId = (string)$ch['id'];
    $ch['updatedAt'] = $ts;
    $delChs = array_values(array_filter(
        is_array($data['deletedChatChannelIds'] ?? null) ? $data['deletedChatChannelIds'] : [],
        fn($id) => (string)$id !== $chId
    ));
    $chs = mergeChatChannelsPhp(is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [], [$ch], $delChs);
    $savedChannel = $ch;
    foreach ($chs as $item) {
        if (is_array($item) && (string)($item['id'] ?? '') === $chId) {
            $savedChannel = $item;
            break;
        }
    }
    writeStoreKeys($pdo, [
        'chatChannels' => $chs,
        'deletedChatChannelIds' => $delChs,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'channel' => $savedChannel, 'chatUpdatedAt' => $ts]);
}

if ($method === 'POST' && $path === '/api/chat/channels/delete') {
    $body = readJsonBody();
    $chId = (string)($body['channelId'] ?? ($body['id'] ?? ''));
    if ($chId === '') jsonOut(['error' => 'channelId required'], 400);
    $data = readStore($pdo);
    $ts = nowIso();
    $prevMsgs = is_array($data['chatMessages'] ?? null) ? $data['chatMessages'] : [];
    $removedMsgIds = [];
    $keptMsgs = [];
    foreach ($prevMsgs as $m) {
        if (!is_array($m)) continue;
        if ((string)($m['channelId'] ?? '') === $chId) {
            if (!empty($m['id'])) $removedMsgIds[] = (string)$m['id'];
        } else {
            $keptMsgs[] = $m;
        }
    }
    $delChs = appendTombstones($data['deletedChatChannelIds'] ?? [], [$chId], 300);
    $delMsgs = !empty($removedMsgIds)
        ? appendTombstones($data['deletedChatMessageIds'] ?? [], $removedMsgIds, 1000)
        : (is_array($data['deletedChatMessageIds'] ?? null) ? $data['deletedChatMessageIds'] : []);
    $chs = array_values(array_filter(
        is_array($data['chatChannels'] ?? null) ? $data['chatChannels'] : [],
        fn($c) => is_array($c) && (string)($c['id'] ?? '') !== $chId
    ));
    writeStoreKeys($pdo, [
        'chatChannels' => $chs,
        'chatMessages' => $keptMsgs,
        'deletedChatChannelIds' => $delChs,
        'deletedChatMessageIds' => $delMsgs,
        'chatUpdatedAt' => $ts,
        'updatedAt' => $ts,
    ]);
    jsonOut(['success' => true, 'channelId' => $chId, 'chatUpdatedAt' => $ts]);
}

// POST /api/chat/upload-chunk (matches src/utils/chatFiles.ts binary chunk upload)
if ($method === 'POST' && $path === '/api/chat/upload-chunk') {
    $uploadId = trim((string)($_GET['uploadId'] ?? ''));
    if (!preg_match('/^[a-zA-Z0-9_-]{8,80}$/', $uploadId)) {
        jsonOut(['error' => 'Invalid uploadId'], 400);
    }
    $chunkIndex = isset($_GET['chunkIndex']) ? (int)$_GET['chunkIndex'] : -1;
    $totalChunks = isset($_GET['totalChunks']) ? (int)$_GET['totalChunks'] : 0;
    $offset = isset($_GET['offset']) ? (int)$_GET['offset'] : -1;
    $totalSize = isset($_GET['totalSize']) ? (int)$_GET['totalSize'] : -1;
    $origName = (string)($_GET['fileName'] ?? 'file.bin');
    $mimeType = trim((string)($_GET['mimeType'] ?? 'application/octet-stream'));
    if ($mimeType === '') $mimeType = 'application/octet-stream';

    $maxBytes = 100 * 1024 * 1024; // 100 MB safety cap on shared hosting
    if ($chunkIndex < 0 || $totalChunks < 1 || $totalChunks > 2000 || $chunkIndex >= $totalChunks || $offset < 0 || $totalSize < 0) {
        jsonOut(['error' => 'Invalid chunk metadata'], 400);
    }
    if ($totalSize > $maxBytes) {
        jsonOut(['error' => 'حجم الملف يتجاوز الحد المسموح على الاستضافة (100 ميجابايت)'], 413);
    }

    $chunkData = file_get_contents('php://input');
    if ($chunkData === false) $chunkData = '';
    if ($offset + strlen($chunkData) > $maxBytes) {
        jsonOut(['error' => 'حجم الملف يتجاوز الحد المسموح على الاستضافة (100 ميجابايت)'], 413);
    }

    $uploadsDir = ensureUploadsDir($config);
    $tmpDir = $uploadsDir . DIRECTORY_SEPARATOR . '.chunks';
    if (!is_dir($tmpDir)) {
        @mkdir($tmpDir, 0750, true);
    }
    $partPath = $tmpDir . DIRECTORY_SEPARATOR . $uploadId . '.part';
    $mode = ($chunkIndex === 0 || !is_file($partPath)) ? 'wb' : 'c+b';
    $fp = @fopen($partPath, $mode);
    if ($fp === false) {
        jsonOut(['error' => 'Failed to open chunk file'], 500);
    }
    fseek($fp, $offset);
    fwrite($fp, $chunkData);
    fclose($fp);
    $receivedBytes = (int)filesize($partPath);

    if ($chunkIndex < $totalChunks - 1) {
        jsonOut([
            'success' => true,
            'completed' => false,
            'chunkIndex' => $chunkIndex,
            'totalChunks' => $totalChunks,
            'receivedBytes' => $receivedBytes,
        ]);
    }

    $nameInfo = buildSafeUploadName($origName);
    if (!in_array($nameInfo['ext'], getAllowedChatExts(), true)) {
        @unlink($partPath);
        jsonOut(['error' => 'File type not allowed'], 400);
    }
    $targetPath = $uploadsDir . DIRECTORY_SEPARATOR . $nameInfo['safeName'];
    if (!@rename($partPath, $targetPath)) {
        @copy($partPath, $targetPath);
        @unlink($partPath);
    }
    $finalSize = is_file($targetPath) ? (int)filesize($targetPath) : $totalSize;
    jsonOut([
        'success' => true,
        'completed' => true,
        'url' => '/api/chat/uploads/' . rawurlencode($nameInfo['safeName']) . '?name=' . rawurlencode($nameInfo['safeOrigName']),
        'fileName' => $nameInfo['safeName'],
        'sizeBytes' => $finalSize,
        'mimeType' => $mimeType,
    ]);
}

// DELETE /api/chat/upload-chunk/{uploadId}
if ($method === 'DELETE' && preg_match('#^/api/chat/upload-chunk/([a-zA-Z0-9_-]{8,80})$#', $path, $um)) {
    $uploadsDir = ensureUploadsDir($config);
    $partPath = $uploadsDir . DIRECTORY_SEPARATOR . '.chunks' . DIRECTORY_SEPARATOR . $um[1] . '.part';
    if (is_file($partPath)) {
        @unlink($partPath);
    }
    jsonOut(['success' => true]);
}

// POST /api/chat/upload
if ($method === 'POST' && $path === '/api/chat/upload') {
    $body = readJsonBody();
    $fileName = (string)($body['fileName'] ?? '');
    $mimeType = trim((string)($body['mimeType'] ?? 'application/octet-stream'));
    $dataUrl = (string)($body['dataUrl'] ?? '');
    if ($fileName === '' || !str_contains($dataUrl, ';base64,')) {
        jsonOut(['error' => 'fileName and base64 dataUrl are required'], 400);
    }
    $parts = explode(';base64,', $dataUrl, 2);
    $decoded = base64_decode($parts[1] ?? '', true);
    if ($decoded === false) {
        jsonOut(['error' => 'Invalid base64 payload'], 400);
    }
    if (strlen($decoded) > 25 * 1024 * 1024) {
        jsonOut(['error' => 'حجم الملف يتجاوز الحد المسموح (25 ميجابايت)'], 413);
    }
    $nameInfo = buildSafeUploadName($fileName);
    if (!in_array($nameInfo['ext'], getAllowedChatExts(), true)) {
        jsonOut(['error' => 'File type not allowed'], 400);
    }
    $uploadsDir = ensureUploadsDir($config);
    $targetPath = $uploadsDir . DIRECTORY_SEPARATOR . $nameInfo['safeName'];
    file_put_contents($targetPath, $decoded);
    jsonOut([
        'success' => true,
        'url' => '/api/chat/uploads/' . rawurlencode($nameInfo['safeName']) . '?name=' . rawurlencode($nameInfo['safeOrigName']),
        'fileName' => $nameInfo['safeName'],
        'sizeBytes' => strlen($decoded),
        'mimeType' => $mimeType !== '' ? $mimeType : 'application/octet-stream',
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
    $mime = function_exists('mime_content_type') ? (mime_content_type($candidate) ?: 'application/octet-stream') : 'application/octet-stream';
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($candidate));
    header('Cache-Control: public, max-age=86400');
    readfile($candidate);
    exit;
}

// POST /api/data (smart non-destructive merge across ALL collections; never wipes chat or concurrent employee writes)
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
    $incTasks = is_array($incoming['tasks'] ?? null) ? $incoming['tasks'] : [];
    $mergedTasks = mergeTasksPhp($currTasks, $incTasks, $delTaskIds);

    $delLeadIds = appendTombstones(
        $current['deletedLeadIds'] ?? [],
        is_array($incoming['deletedLeadIds'] ?? null) ? $incoming['deletedLeadIds'] : [],
        1000
    );
    $delTeamIds = appendTombstones(
        $current['deletedTeamMemberIds'] ?? [],
        is_array($incoming['deletedTeamMemberIds'] ?? null) ? $incoming['deletedTeamMemberIds'] : [],
        500
    );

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

    if (is_array($incoming['team'] ?? null)) {
        $updates['team'] = mergeById(is_array($current['team'] ?? null) ? $current['team'] : [], $incoming['team'], $delTeamIds);
        $updates['deletedTeamMemberIds'] = $delTeamIds;
    }
    if (is_array($incoming['leads'] ?? null)) {
        $updates['leads'] = mergeById(is_array($current['leads'] ?? null) ? $current['leads'] : [], $incoming['leads'], $delLeadIds);
        $updates['deletedLeadIds'] = $delLeadIds;
    }
    if (is_array($incoming['meetings'] ?? null)) {
        $updates['meetings'] = mergeById(is_array($current['meetings'] ?? null) ? $current['meetings'] : [], $incoming['meetings']);
    }
    if (is_array($incoming['clientRenewals'] ?? null)) {
        $updates['clientRenewals'] = mergeById(is_array($current['clientRenewals'] ?? null) ? $current['clientRenewals'] : [], $incoming['clientRenewals']);
    }
    if (is_array($incoming['seoDailyEntries'] ?? null)) {
        $updates['seoDailyEntries'] = mergeById(is_array($current['seoDailyEntries'] ?? null) ? $current['seoDailyEntries'] : [], $incoming['seoDailyEntries']);
    }
    if (is_array($incoming['attendanceRecords'] ?? null)) {
        $updates['attendanceRecords'] = mergeAttendancePhp(
            is_array($current['attendanceRecords'] ?? null) ? $current['attendanceRecords'] : [],
            $incoming['attendanceRecords']
        );
        $updates['attendanceUpdatedAt'] = $ts;
    }

    $otherKeys = [
        'emails', 'deals', 'brandConfig', 'reports', 'activities',
        'marketingBoards', 'deletedMarketingCardIds', 'deletedMarketingListIds',
        'seoTeamMemberIds', 'seoExcelTemplate',
    ];
    foreach ($otherKeys as $k) {
        if (array_key_exists($k, $incoming)) {
            $updates[$k] = $incoming[$k];
        }
    }

    // Explicitly preserve chatMessages, chatChannels, deletedChatMessageIds, deletedChatChannelIds, chatUpdatedAt, financePinHash, adminAuditLogs
    writeStoreKeys($pdo, $updates);
    jsonOut(['success' => true, 'timestamp' => $ts, 'updatedAt' => $ts, 'tasksUpdatedAt' => $ts, 'tasksCount' => count($mergedTasks)]);
}

jsonOut(['error' => 'Endpoint not found', 'path' => $path], 404);
