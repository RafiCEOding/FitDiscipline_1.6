<?php
// FitDiscipline API — router mungil untuk URL rapi.
// Apache (.htaccess) mengarahkan /api/* ke sini; file api/*.php tetap bisa diakses langsung.
// Tahap 4 melayani: GET /api/health, POST /api/v1/sync/push,
// GET /api/v1/sync/pull (+ GET / info versi)

declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Normalisasi: dukung akses via subfolder /fitdiscipline-api maupun domain produksi.
$prefixes = ['/fitdiscipline-api', '/api'];
$route = $path;
foreach ([$path] as $p) {
    if (str_starts_with($p, '/fitdiscipline-api/api/')) {
        $route = substr($p, strlen('/fitdiscipline-api'));
        break;
    }
    if ($p === '/fitdiscipline-api' || $p === '/fitdiscipline-api/') {
        $route = '/';
        break;
    }
}

if ($route === '/api/health' || $route === '/api/health.php') {
    require __DIR__ . '/api/health.php';
    exit;
}

if ($route === '/api/v1/sync/push' || $route === '/api/push.php') {
    require __DIR__ . '/api/push.php';
    exit;
}

if ($route === '/api/v1/sync/pull' || $route === '/api/pull.php') {
    require __DIR__ . '/api/pull.php';
    exit;
}

if ($route === '/') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'name'      => 'fitdiscipline-api',
        'version'   => 'v1-dev',
        'endpoints' => ['GET /api/health', 'POST /api/v1/sync/push', 'GET /api/v1/sync/pull'],
    ]);
    exit;
}

http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['status' => 'error', 'message' => 'Not found']);
