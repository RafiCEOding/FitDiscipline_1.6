<?php
// GET /api/v1/sync/pull?device_id=<uuid>[&since=<waktu>] — ambil backup milik 1 HP.
// Tanpa login: device_id wajib (query atau header X-Device-Id).
// since opsional: 'YYYY-MM-DD HH:MM:SS' atau ISO8601, filter updated_at > since.
// OK: {"status":"ok","count":N,"sessions":[...]} (updated_at ASC, maks 500).

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/validate.php';

$deviceId = $_GET['device_id'] ?? ($_SERVER['HTTP_X_DEVICE_ID'] ?? null);
if (!fit_uuid_ok($deviceId)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'device_id harus UUID']);
    exit;
}

$since = $_GET['since'] ?? null;
$sinceSql = null;
if ($since !== null && $since !== '') {
    if (!is_string($since)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'since tidak valid']);
        exit;
    }
    try {
        $dt = new DateTime($since);
        $sinceSql = $dt->format('Y-m-d H:i:s');
    } catch (Throwable $e) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'since tidak valid']);
        exit;
    }
}

try {
    $db = getDb();
    if ($sinceSql === null) {
        $stmt = $db->prepare(
            'SELECT client_uuid, device_id, exercise_name, date, completed_reps,
                    completed_sets, duration_seconds, is_completed,
                    DATE_FORMAT(updated_at, "%Y-%m-%dT%H:%i:%s+00:00") AS updated_at
             FROM workout_sessions_backup
             WHERE device_id = :did
             ORDER BY updated_at ASC
             LIMIT 500'
        );
        $stmt->execute([':did' => $deviceId]);
    } else {
        $stmt = $db->prepare(
            'SELECT client_uuid, device_id, exercise_name, date, completed_reps,
                    completed_sets, duration_seconds, is_completed,
                    DATE_FORMAT(updated_at, "%Y-%m-%dT%H:%i:%s+00:00") AS updated_at
             FROM workout_sessions_backup
             WHERE device_id = :did AND updated_at > :since
             ORDER BY updated_at ASC
             LIMIT 500'
        );
        $stmt->execute([':did' => $deviceId, ':since' => $sinceSql]);
    }
    $rows = $stmt->fetchAll();
    foreach ($rows as &$r) {
        $r['completed_reps'] = (int) $r['completed_reps'];
        $r['completed_sets'] = (int) $r['completed_sets'];
        $r['duration_seconds'] = (int) $r['duration_seconds'];
        $r['is_completed'] = (int) $r['is_completed'];
    }
    unset($r);
    echo json_encode(['status' => 'ok', 'count' => count($rows), 'sessions' => $rows]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Gagal membaca']);
}
