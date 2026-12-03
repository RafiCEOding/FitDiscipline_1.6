import Dexie, { type Table } from 'dexie';
import type { DeviceIdentity, Exercise, Schedule, WorkoutSession } from '../../domain/model';
import type { PoseType } from '../../domain/model/pose-type';
import { allExercises, getExercise } from '../../domain/model/exercise-registry';

/**
 * Dexie (IndexedDB) - pengganti Room (BLUEPRINT-PWA.md §4).
 * Skema mengikuti Room asli + kolom sinkronisasi dari desain backend Laragon.
 */
export class FitDisciplineDatabase extends Dexie {
  exercises!: Table<Exercise, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  schedules!: Table<Schedule, string>;
  devices!: Table<DeviceIdentity, string>;

  constructor() {
    super('fitdiscipline');
    this.version(1).stores({
      exercises: 'id, poseType',
      workoutSessions: 'id, exerciseId, date, clientUuid, pendingSync, updatedAt',
      schedules: 'id, exerciseId, dayOfWeek, isEnabled',
      devices: 'deviceId',
    });
  }
}

export const db = new FitDisciplineDatabase();

/** UUID v4 dengan fallback untuk browser lama / konteks non-secure. */
export function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Sinkronkan tabel exercises dengan Exercise Registry:
 * - tambahkan olahraga baru tanpa menimpa target yang sudah diubah user;
 * - perbarui nama/poseType bila registry berubah;
 * - kembalikan urutan sesuai registry agar UI deterministik.
 */
export async function seedExercises(): Promise<Exercise[]> {
  const existing = await db.exercises.toArray();
  const byId = new Map(existing.map((e) => [e.id, e]));
  const missing: Exercise[] = [];
  const updated: Exercise[] = [];

  for (const def of allExercises()) {
    const current = byId.get(def.id);
    if (!current) {
      missing.push({
        id: def.id,
        name: def.name,
        targetReps: def.defaultTargetValue,
        targetSets: def.defaultTargetSets,
        poseType: def.id as PoseType,
      });
    } else if (current.name !== def.name || current.poseType !== def.id) {
      updated.push({ ...current, name: def.name, poseType: def.id as PoseType });
    }
  }

  if (missing.length > 0) await db.exercises.bulkPut(missing);
  if (updated.length > 0) await db.exercises.bulkPut(updated);

  const merged = new Map([...existing, ...missing, ...updated].map((e) => [e.id, e]));
  const known = allExercises()
    .map((def) => merged.get(def.id))
    .filter((e): e is Exercise => e !== undefined);
  const extras = [...merged.values()].filter((e) => !getExercise(e.id));
  return [...known, ...extras];
}

/** Ambil (atau buat) identitas perangkat untuk backup-tanpa-login. */
export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await db.devices.toCollection().first();
  if (existing) return existing.deviceId;
  const deviceId = newUuid();
  await db.devices.put({ deviceId, createdAt: Date.now() });
  return deviceId;
}

/** Format tanggal lokal sebagai YYYY-MM-DD (bukan UTC) agar cocok dengan zona user. */
export function toIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}
