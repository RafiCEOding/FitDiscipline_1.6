import type { WorkoutSession } from '../../domain/model';

/**
 * SyncClient - klien tipis untuk backend Laragon yang SUDAH jadi & teruji:
 *   GET  /api/health
 *   POST /api/v1/sync/push
 *   GET  /api/v1/sync/pull?device_id=..&since=..
 *
 * Backend di C:\laragon\www\fitdiscipline-api (PHP native + MySQL).
 * Backup-tanpa-login: identitas dibawa lewat header X-Device-Id (UUID v4).
 *
 * Catatan URL: karena PWA di-host di origin yang sama dengan API saat di Laragon,
 * request bersifat same-origin sehingga tidak butuh konfigurasi CORS.
 */

/** Kontrak body yang diharapkan api/push.php. */
interface PushBodySession {
  client_uuid: string;
  exercise_name: string;
  date: string;
  completed_reps: number;
  completed_sets: number;
  duration_seconds: number;
  is_completed: number;
}

interface PushRequest {
  device_id: string;
  sessions: PushBodySession[];
}

interface PushResponse {
  status: 'ok' | 'error';
  received?: number;
  stored?: number;
  message?: string;
}

interface PullResponseSession {
  client_uuid: string;
  device_id: string;
  exercise_name: string;
  date: string;
  completed_reps: number;
  completed_sets: number;
  duration_seconds: number;
  is_completed: number;
  updated_at: string;
}

interface PullResponse {
  status: 'ok' | 'error';
  count: number;
  sessions: PullResponseSession[];
  message?: string;
}

export interface HealthResult {
  ok: boolean;
  db: 'up' | 'down' | 'unknown';
  message?: string;
}

export interface SyncOutcome {
  pushed: number;
  pulled: number;
  ok: boolean;
  message?: string;
}

/** Batas per push, harus sama dengan FIT_MAX_BATCH di api/validate.php. */
const MAX_BATCH = 200;

export class SyncClient {
  constructor(private readonly baseUrl: string) {}

  private endpoint(path: string): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    return `${base}${path}`;
  }

  async health(): Promise<HealthResult> {
    try {
      const res = await fetch(this.endpoint('/api/health'), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json()) as { status?: string; db?: string; message?: string };
      return {
        ok: res.ok && data.status === 'ok',
        db: data.db === 'up' ? 'up' : data.db === 'down' ? 'down' : 'unknown',
        message: data.message,
      };
    } catch {
      return { ok: false, db: 'unknown', message: 'Server tidak terjangkau' };
    }
  }

  /**
   * Kirim batch sesi. Idempoten di sisi server (client_uuid jadi primary key),
   * jadi retry yang tidak sengaja tidak menggandakan data.
   */
  async push(deviceId: string, sessions: readonly WorkoutSession[]): Promise<PushResponse> {
    if (sessions.length === 0) return { status: 'ok', received: 0, stored: 0 };

    const chunks: PushBodySession[][] = [];
    for (let i = 0; i < sessions.length; i += MAX_BATCH) {
      chunks.push(sessions.slice(i, i + MAX_BATCH).map(toPushSession));
    }

    let received = 0;
    let stored = 0;

    for (const chunk of chunks) {
      const body: PushRequest = { device_id: deviceId, sessions: chunk };
      const res = await fetch(this.endpoint('/api/v1/sync/push'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Device-Id': deviceId,
        },
        body: JSON.stringify(body),
      });

      const data = (await res.json()) as PushResponse;
      if (!res.ok || data.status !== 'ok') {
        throw new Error(data.message ?? `Push gagal (HTTP ${res.status})`);
      }
      received += data.received ?? 0;
      stored += data.stored ?? 0;
    }

    return { status: 'ok', received, stored };
  }

  /** Tarik sesi milik device ini yang berubah setelah `since` (epoch ms). */
  async pull(deviceId: string, sinceEpochMs?: number): Promise<PullResponseSession[]> {
    const params = new URLSearchParams({ device_id: deviceId });
    if (sinceEpochMs !== undefined) {
      params.set('since', new Date(sinceEpochMs).toISOString());
    }
    const res = await fetch(`${this.endpoint('/api/v1/sync/pull')}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'X-Device-Id': deviceId },
    });
    const data = (await res.json()) as PullResponse;
    if (!res.ok || data.status !== 'ok') {
      throw new Error(data.message ?? `Pull gagal (HTTP ${res.status})`);
    }
    return data.sessions ?? [];
  }

  /** Siklus penuh: push pending, lalu pull perubahan dari server. */
  async sync(deviceId: string, pending: readonly WorkoutSession[], sinceEpochMs?: number): Promise<SyncOutcome> {
    const pushedRes = await this.push(deviceId, pending);
    const pulled = await this.pull(deviceId, sinceEpochMs);
    return { pushed: pushedRes.stored ?? 0, pulled: pulled.length, ok: true };
  }
}

function toPushSession(s: WorkoutSession): PushBodySession {
  return {
    client_uuid: s.clientUuid,
    // Backend membatasi pada PUSH_UP / SIT_UP (scope dikunci, api/validate.php).
    exercise_name: s.exerciseId,
    date: s.date,
    completed_reps: s.completedReps,
    completed_sets: s.completedSets,
    duration_seconds: s.durationSeconds,
    is_completed: s.isCompleted ? 1 : 0,
  };
}
