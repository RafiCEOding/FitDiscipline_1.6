import Dexie, { type Table } from 'dexie';
import type { DeviceIdentity, Exercise, Schedule, WorkoutSession } from '../../domain/model';
import { PoseType } from '../../domain/model/pose-type';
import { resolvePoseConfig } from '../../domain/model/pose-config';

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
 * Isi latihan bawaan sesuai scope dikunci: Push-Up 3x10 dan Sit-Up 3x15 (§6.5).
 * Id dibuat sekali lalu disimpan, agar jadwal/sesi rujukan id yang sama.
 */
export async function seedExercises(): Promise<Exercise[]> {
  const existing = await db.exercises.toArray();
  if (existing.length > 0) return existing;

  const seed: Exercise[] = [PoseType.PUSH_UP, PoseType.SIT_UP].map((poseType) => {
    const cfg = resolvePoseConfig(poseType);
    return {
      id: poseType, // id stabil & mudah dibaca
      name: cfg.displayName,
      targetReps: cfg.defaultTargetReps,
      targetSets: cfg.defaultTargetSets,
      poseType,
    };
  });

  await db.exercises.bulkPut(seed);
  return seed;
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
