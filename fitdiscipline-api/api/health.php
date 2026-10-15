<?php
// GET /api/health — cek koneksi HTTP + database. Tanpa auth (backup-tanpa-login).
// Respons OK:   {"status":"ok","db":"up","time":"..."}  (HTTP 200)
// Respons DB mati: {"status":"error","db":"down",...}  (HTTP 500)

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/../config/db.php';

try {
    $db = getDb();
    $db->query('SELECT 1');
    echo json_encode([
        'status' => 'ok',
        'db'     => 'up',
        'time'   => gmdate('c'),
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'status'  => 'error',
        'db'      => 'down',
        'message' => 'Database unreachable',
        'time'    => gmdate('c'),
    ]);
}
