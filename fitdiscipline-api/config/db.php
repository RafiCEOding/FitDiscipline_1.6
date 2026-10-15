<?php
// FitDiscipline API — koneksi database (Laragon dev + produksi).
// Kredensial dibaca dari environment, jatuh ke default Laragon bila tidak diset.
// Produksi: set FITDISCIPLINE_DB_* via vhost/.env, JANGAN hardcode password di sini.

declare(strict_types=1);

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('FITDISCIPLINE_DB_HOST') ?: '127.0.0.1';
    $port = getenv('FITDISCIPLINE_DB_PORT') ?: '3306';
    $name = getenv('FITDISCIPLINE_DB_NAME') ?: 'fitdiscipline';
    $user = getenv('FITDISCIPLINE_DB_USER') ?: 'root';
    $pass = getenv('FITDISCIPLINE_DB_PASS') ?: '';

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $name);
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);

    return $pdo;
}
