import type { UserStats, WorkoutSession } from '../domain/model';
import { exerciseCountUnit } from '../domain/model/exercise-registry';
import { clampWeeklyTarget, DEFAULT_WEEKLY_TARGET } from '../core/preferences';
import { toIsoDate } from './local/db';

/** Ubah Date -> YYYY-MM-DD lokal (tanpa UTC shift). */
function isoOf(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Hitung statistik turunan dari daftar sesi (BLUEPRINT-PWA.md §7.6).
 * Murni fungsi — mudah di-test, tidak menyentuh IndexedDB.
 */
export function computeUserStats(sessions: readonly WorkoutSession[], now: Date = new Date()): UserStats {
  const done = sessions.filter((s) => s.isCompleted);
  const totalWorkouts = done.length;
  // Hanya olahraga berbasis rep; detik Plank tidak boleh tercampur sebagai rep.
  const totalReps = done
    .filter((s) => exerciseCountUnit(s.exerciseId) === 'rep')
    .reduce((a, s) => a + s.completedReps, 0);
  const totalDurationSeconds = done.reduce((a, s) => a + s.durationSeconds, 0);

  // Kumpulan tanggal unik yang ada sesi selesai.
  const days = new Set(done.map((s) => s.date));

  // Streak berjalan: mundur dari hari ini (toleransi: belum latihan hari ini -> mulai dari kemarin).
  let currentStreak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(isoOf(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(isoOf(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Streak terpanjang: pindai tanggal unik terurut.
  const sorted = [...days].sort();
  let longestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    if (prev === null) {
      run = 1;
    } else {
      const a = new Date(`${prev}T00:00:00`);
      const b = new Date(`${d}T00:00:00`);
      const diff = Math.round((b.getTime() - a.getTime()) / 86400000);
      run = diff === 1 ? run + 1 : 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = d;
  }

  // 7 hari terakhir (termasuk hari ini): hitung sesi per hari.
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStartIso = isoOf(weekStart);
  const todayIso = toIsoDate(now);
  const thisWeekCount = done.filter((s) => s.date >= weekStartIso && s.date <= todayIso).length;

  return {
    currentStreak,
    longestStreak,
    totalWorkouts,
    totalReps,
    totalDurationSeconds,
    thisWeekCount,
  };
}

export interface WeeklyProgress {
  target: number;
  count: number;
  completed: boolean;
  remaining: number;
  progress: number;
  weekStart: string;
  weekEnd: string;
}

export function computeWeeklyProgress(
  sessions: readonly WorkoutSession[],
  target = DEFAULT_WEEKLY_TARGET,
  now: Date = new Date(),
): WeeklyProgress {
  const safeTarget = clampWeeklyTarget(target);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStartDate = new Date(today);
  weekStartDate.setDate(weekStartDate.getDate() - 6);
  const weekStart = isoOf(weekStartDate);
  const weekEnd = isoOf(today);
  const count = sessions.filter(
    (s) => s.isCompleted && s.date >= weekStart && s.date <= weekEnd,
  ).length;
  return {
    target: safeTarget,
    count,
    completed: count >= safeTarget,
    remaining: Math.max(0, safeTarget - count),
    progress: Math.min(1, count / safeTarget),
    weekStart,
    weekEnd,
  };
}

export type AchievementBadgeId = 'STREAK_3' | 'STREAK_7' | 'STREAK_30' | 'REP_RECORD';

export interface AchievementBadge {
  id: AchievementBadgeId;
  label: string;
  description: string;
  unlocked: boolean;
  value: number;
}

export function maxSingleSessionReps(sessions: readonly WorkoutSession[]): number {
  return sessions.reduce((max, s) => {
    if (!s.isCompleted || s.completedReps <= 0 || exerciseCountUnit(s.exerciseId) !== 'rep') return max;
    return Math.max(max, s.completedReps);
  }, 0);
}

export function isNewRepRecord(candidate: WorkoutSession, previous: readonly WorkoutSession[]): boolean {
  if (!candidate.isCompleted || candidate.completedReps <= 0 || exerciseCountUnit(candidate.exerciseId) !== 'rep') {
    return false;
  }
  return candidate.completedReps > maxSingleSessionReps(previous);
}

export function computeAchievements(sessions: readonly WorkoutSession[]): AchievementBadge[] {
  const stats = computeUserStats(sessions);
  const record = maxSingleSessionReps(sessions);
  return [
    {
      id: 'STREAK_3',
      label: 'Streak 3 hari',
      description: 'Mencapai streak 3 hari.',
      unlocked: stats.longestStreak >= 3,
      value: stats.longestStreak,
    },
    {
      id: 'STREAK_7',
      label: 'Streak 7 hari',
      description: 'Mencapai streak 7 hari.',
      unlocked: stats.longestStreak >= 7,
      value: stats.longestStreak,
    },
    {
      id: 'STREAK_30',
      label: 'Streak 30 hari',
      description: 'Mencapai streak 30 hari.',
      unlocked: stats.longestStreak >= 30,
      value: stats.longestStreak,
    },
    {
      id: 'REP_RECORD',
      label: 'Rekor rep terbanyak',
      description: 'Sesi terbaik berdasarkan jumlah rep dalam satu sesi.',
      unlocked: record > 0,
      value: record,
    },
  ];
}

/** Hitung jumlah sesi per hari untuk 7 hari terakhir (label + count). */
export function weeklyBreakdown(
  sessions: readonly WorkoutSession[],
  now: Date = new Date(),
): { date: string; label: string; count: number }[] {
  const out: { date: string; label: string; count: number }[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - i);
    const iso = isoOf(d);
    const count = sessions.filter((s) => s.isCompleted && s.date === iso).length;
    out.push({ date: iso, label: `${d.getDate()}/${d.getMonth() + 1}`, count });
  }
  return out;
}
