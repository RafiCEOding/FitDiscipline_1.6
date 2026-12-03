import type { PoseType } from './pose-type';

/** Latihan yang bisa dipilih di Exercise Picker (§7.2). */
export interface Exercise {
  id: string;
  name: string;
  /** Target per set: rep, atau detik untuk olahraga countType 'duration'. */
  targetReps: number;
  targetSets: number;
  poseType: PoseType;
}

/** Sesi latihan yang sudah selesai (§3, §4). */
export interface WorkoutSession {
  id: string;
  exerciseId: string;
  /** ISO date, format YYYY-MM-DD. */
  date: string;
  /** Jumlah rep, atau detik tahan untuk olahraga countType 'duration'. */
  completedReps: number;
  completedSets: number;
  durationSeconds: number;
  isCompleted: boolean;
  /** UUID dari klien; PK di sisi server -> anti-duplikat saat retry. */
  clientUuid: string;
  /** true = belum terkirim ke Laragon. */
  pendingSync: boolean;
  /** true = sesi contoh untuk demo; tidak ikut disinkronkan. */
  isDemo?: boolean;
  /** epoch ms; dipakai filter `since` saat pull. */
  updatedAt: number;
  createdAt: number;
}

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Jadwal latihan per hari (§3, §4). */
export interface Schedule {
  id: string;
  exerciseId: string;
  /** 0 = Minggu ... 6 =Sabtu (mengikuti Date#getDay). */
  dayOfWeek: DayOfWeek;
  hour: number;
  minute: number;
  isEnabled: boolean;
  createdAt: number;
}

/** Identitas perangkat untuk backup-tanpa-login (header X-Device-Id). */
export interface DeviceIdentity {
  deviceId: string;
  createdAt: number;
}

/** Statistik turunan (§7.6) - dihitung on-demand, tidak disimpan. */
export interface UserStats {
  currentStreak: number;
  longestStreak: number;
  totalWorkouts: number;
  totalReps: number;
  totalDurationSeconds: number;
  thisWeekCount: number;
}

export const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

export function dayName(day: number): string {
  return DAY_NAMES_ID[day] ?? '?';
}
