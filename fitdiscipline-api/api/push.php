<?php
// POST /api/v1/sync/push — terima batch sesi dari Android, upsert idempoten.
// Identitas: header X-Device-Id (fallback: body device_id). Tanpa login.
// Body: {"device_id":"<uuid>","sessions":[{client_uuid,exercise_name,date,
//         completed_reps,completed_sets,duration_seconds,is_completed}, ...]}
// OK: {"status":"ok","received":N,"stored":N} | Gagal validasi: 4xx JSON.

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/validate.php';

$raw = file_get_contents('php://input');
$body = json_decode($raw === false ? '' : $raw, true);
if (!is_array($body)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Body harus JSON']);
    exit;
}

$deviceId = $_SERVER['HTTP_X_DEVICE_ID'] ?? $body['device_id'] ?? null;
if (!fit_uuid_ok($deviceId)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'device_id (X-Device-Id) harus UUID']);
    exit;
}

$sessions = $body['sessions'] ?? null;
if (!is_array($sessions) || $sessions === []) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'sessions harus array non-kosong']);
    exit;
}
if (count($sessions) > FIT_MAX_BATCH) {
    http_response_code(413);
    echo json_encode(['status' => 'error', 'message' => 'Maksimal ' . FIT_MAX_BATCH . ' sesi per push']);
    exit;
}

foreach ($sessions as $i => $s) {
    if (!is_array($s)) {
        http_response_code(422);
        echo json_encode(['status' => 'error', 'message' => "sessions[$i] harus objek", 'index' => $i]);
        exit;
    }
    $check = fit_session_ok($s);
    if (!$check['ok']) {
        http_response_code(422);
        echo json_encode(['status' => 'error', 'message' => "sessions[$i]: " . $check['message'], 'index' => $i]);
        exit;
    }
}

try {
    $db = getDb();
    $db->beginTransaction();

    $stmtDevice = $db->prepare(
        'INSERT INTO devices (device_id, last_seen_at) VALUES (:id, NOW())
         ON DUPLICATE KEY UPDATE last_seen_at = NOW()'
    );
    $stmtDevice->execute([':id' => $deviceId]);

    // Idempoten: client_uuid PK — retry WorkManager tidak menggandakan baris.
    $stmtUpsert = $db->prepare(
        'INSERT INTO workout_sessions_backup
           (client_uuid, device_id, exercise_name, date, completed_reps,
            completed_sets, duration_seconds, is_completed)
         VALUES (:cuuid, :did, :ex, :date, :reps, :sets, :dur, :done)
         ON DUPLICATE KEY UPDATE
           device_id = VALUES(device_id), exercise_name = VALUES(exercise_name),
           date = VALUES(date), completed_reps = VALUES(completed_reps),
           completed_sets = VALUES(completed_sets),
           duration_seconds = VALUES(duration_seconds),
           is_completed = VALUES(is_completed)'
    );

    $stored = 0;
    foreach ($sessions as $s) {
        $stmtUpsert->execute([
            ':cuuid' => $s['client_uuid'],
            ':did'   => $deviceId,
            ':ex'    => $s['exercise_name'],
            ':date'  => $s['date'],
            ':reps'  => $s['completed_reps'],
            ':sets'  => $s['completed_sets'],
            ':dur'   => $s['duration_seconds'],
            ':done'  => $s['is_completed'] ? 1 : 0,
        ]);
        $stored++;
    }

    $db->commit();
    echo json_encode(['status' => 'ok', 'received' => count($sessions), 'stored' => $stored]);
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) {
        $db->rollBack();
    }
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Gagal menyimpan']);
}
