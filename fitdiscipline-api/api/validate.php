<?php
// FitDiscipline API — validasi bersama push/pull (backup-tanpa-login, scope dikunci).

declare(strict_types=1);

const FIT_MAX_BATCH = 200;

function fit_uuid_ok(mixed $v): bool
{
    return is_string($v) && (bool) preg_match(
        '/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/',
        $v
    );
}

function fit_date_ok(mixed $v): bool
{
    if (!is_string($v)) {
        return false;
    }
    $d = DateTime::createFromFormat('Y-m-d', $v);
    return $d && $d->format('Y-m-d') === $v;
}

function fit_int_ok(mixed $v, int $min = 0, int $max = 1000000): bool
{
    return is_int($v) && $v >= $min && $v <= $max;
}

/** ID olahraga dari Exercise Registry klien: huruf besar, angka, garis bawah. */
function fit_exercise_id_ok(mixed $v): bool
{
    return is_string($v) && (bool) preg_match('/^[A-Z][A-Z0-9_]{1,39}$/', $v);
}

/** @return array{ok:bool,message?:string,index?:int} */
function fit_session_ok(array $s): array
{
    if (!fit_uuid_ok($s['client_uuid'] ?? null)) {
        return ['ok' => false, 'message' => 'client_uuid harus UUID'];
    }
    if (!fit_exercise_id_ok($s['exercise_name'] ?? null)) {
        return ['ok' => false, 'message' => 'exercise_name harus ID olahraga (A-Z, 0-9, _)'];
    }
    if (!fit_date_ok($s['date'] ?? null)) {
        return ['ok' => false, 'message' => 'date harus YYYY-MM-DD'];
    }
    foreach (['completed_reps', 'completed_sets', 'duration_seconds'] as $k) {
        if (!fit_int_ok($s[$k] ?? null)) {
            return ['ok' => false, 'message' => "$k harus int >= 0"];
        }
    }
    $c = $s['is_completed'] ?? null;
    if (!in_array($c, [0, 1, true, false], true)) {
        return ['ok' => false, 'message' => 'is_completed harus 0/1'];
    }
    return ['ok' => true];
}
