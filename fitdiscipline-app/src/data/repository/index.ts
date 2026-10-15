import type { Schedule, WorkoutSession } from '../../domain/model';
import { db, getOrCreateDeviceId, newUuid, toIsoDate } from '../local/db';
import { SyncClient, type SyncOutcome } from '../remote/sync-client';

/**
 * Repository latihan - implementasi repository pada data layer.
 * Menulis selalu ke IndexedDB dulu (offline-first), lalu ditandai pendingSync.
 */
export class WorkoutRepository {
  async logSession(input: {
    exerciseId: string;
    completedReps: number;
    completedSets: number;
    durationSeconds: number;
    isCompleted?: boolean;
  }): Promise<WorkoutSession> {
    const now = Date.now();
    const clientUuid = newUuid();
    const session: WorkoutSession = {
      id: clientUuid,
      exerciseId: input.exerciseId,
      date: toIsoDate(),
      completedReps: input.completedReps,
      completedSets: input.completedSets,
      durationSeconds: input.durationSeconds,
      isCompleted: input.isCompleted ?? true,
      clientUuid,
      pendingSync: true,
      updatedAt: now,
      createdAt: now,
    };
    await db.workoutSessions.put(session);
    return session;
  }

  async getAll(): Promise<WorkoutSession[]> {
    return db.workoutSessions.orderBy('date').reverse().toArray();
  }

  async getPendingSync(): Promise<WorkoutSession[]> {
    // JANGAN where('pendingSync').equals(1): boolean bukan key index yang
    // valid di IndexedDB sehingga entri index-nya kosong dan query selalu
    // mengembalikan [] (sync diam-diam tidak pernah mengirim). Full-scan
    // + filter boolean aman untuk skala data aplikasi ini.
    return db.workoutSessions.filter((s) => !!s.pendingSync).toArray();
  }

  async markSynced(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await Promise.all(
      ids.map((id) =>
        db.workoutSessions.update(id, { pendingSync: false, updatedAt: Date.now() }),
      ),
    );
  }

  /** Kembalikan sesi dari server yang belum ada secara lokal (restore ke HP baru). */
  async mergeRemote(sessions: readonly WorkoutSession[]): Promise<number> {
    if (sessions.length === 0) return 0;
    const existingIds = new Set((await db.workoutSessions.toCollection().primaryKeys()) as string[]);
    const toAdd = sessions.filter((s) => !existingIds.has(s.clientUuid));
    if (toAdd.length > 0) await db.workoutSessions.bulkPut(toAdd);
    return toAdd.length;
  }

  async deleteSession(id: string): Promise<void> {
    await db.workoutSessions.delete(id);
  }
}

/** Sinkronisasi dengan backend Laragon. */
export class SyncService {
  constructor(private readonly client: SyncClient) {}

  async run(): Promise<SyncOutcome> {
    const deviceId = await getOrCreateDeviceId();
    const repo = new WorkoutRepository();

    const pending = await repo.getPendingSync();
    const pushed = await this.client.push(deviceId, pending);
    if (pending.length > 0) {
      await repo.markSynced(pending.map((s) => s.id));
    }

    // Tarik perubahan remote hanya bila user pernah punya sesi (avoid restore sia-sia).
    const local = await repo.getAll();
    const since = local.length > 0 ? Math.max(...local.map((s) => s.updatedAt)) : undefined;
    const remote = await this.client.pull(deviceId, since);
    const merged = await repo.mergeRemote(remote.map(fromPullDto));

    return { pushed: pushed.stored ?? 0, pulled: merged, ok: true };
  }
}

interface PullDto {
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

function fromPullDto(dto: PullDto): WorkoutSession {
  const updatedAt = Date.parse(dto.updated_at);
  return {
    id: dto.client_uuid,
    exerciseId: dto.exercise_name,
    date: dto.date,
    completedReps: dto.completed_reps,
    completedSets: dto.completed_sets,
    durationSeconds: dto.duration_seconds,
    isCompleted: dto.is_completed === 1,
    clientUuid: dto.client_uuid,
    // Sesi dari server tidak perlu dikirim balik.
    pendingSync: false,
    updatedAt: Number.isNaN(updatedAt) ? Date.now() : updatedAt,
    createdAt: Number.isNaN(updatedAt) ? Date.now() : updatedAt,
  };
}

/**
 * ReminderService - PENGINGAT DALAM APLIKASI SAJA (BLUEPRINT-PWA.md §5, Opsi B).
 *
 * TIDAK ada notifikasi OS, TIDAK ada push, TIDAK ada alarm. Fungsi ini hanya
 * membaca jadwal hari ini dan mengembalikan kartu info untuk ditampilkan di
 * Home. Tidak bergetar dan tidak berbunyi.
 */
export interface TodayReminder {
  schedule: Schedule;
  exerciseName: string;
  timeLabel: string;
  /** 'upcoming' = belum jam; 'now' = sudah lewat <= graceMinutes. */
  kind: 'upcoming' | 'now';
  minutesUntil: number;
}

export const REMINDER_GRACE_MINUTES = 120;

export async function getTodayReminder(now: Date = new Date()): Promise<TodayReminder | null> {
  const today = now.getDay();
  const schedules = await db.schedules.where('dayOfWeek').equals(today).toArray();
  const active = schedules.filter((s) => s.isEnabled);
  if (active.length === 0) return null;

  const exercises = await db.exercises.toArray();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const candidates = active
    .map((schedule) => {
      const scheduledMinutes = schedule.hour * 60 + schedule.minute;
      const delta = nowMinutes - scheduledMinutes;
      const exerciseName = exercises.find((e) => e.id === schedule.exerciseId)?.name ?? schedule.exerciseId;
      return {
        schedule,
        exerciseName,
        timeLabel: `${`${schedule.hour}`.padStart(2, '0')}:${`${schedule.minute}`.padStart(2, '0')}`,
        kind: delta >= 0 ? ('now' as const) : ('upcoming' as const),
        minutesUntil: scheduledMinutes - nowMinutes,
      };
    })
    .filter((r) => r.kind === 'upcoming' || r.minutesUntil >= -REMINDER_GRACE_MINUTES);

  if (candidates.length === 0) return null;

  // Prioritaskan yang paling mendesak (paling dekat atau paling terlambat).
  candidates.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return candidates[0]!;
}
