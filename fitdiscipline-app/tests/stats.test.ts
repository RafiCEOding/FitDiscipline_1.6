import { describe, expect, it } from 'vitest';
import {
  computeAchievements,
  computeUserStats,
  computeWeeklyProgress,
  isNewRepRecord,
  maxSingleSessionReps,
  weeklyBreakdown,
} from '../src/data/stats';
import type { WorkoutSession } from '../src/domain/model';

function sess(date: string, reps = 10, exerciseId = 'PUSH_UP'): WorkoutSession {
  return {
    id: `${date}-${reps}-${Math.random()}`,
    exerciseId,
    date,
    completedReps: reps,
    completedSets: 3,
    durationSeconds: 300,
    isCompleted: true,
    clientUuid: `${date}-${reps}-${Math.random()}`,
    pendingSync: false,
    updatedAt: Date.parse(`${date}T12:00:00`),
    createdAt: Date.parse(`${date}T12:00:00`),
  };
}

describe('computeUserStats', () => {
  it('kosong -> semua nol', () => {
    const s = computeUserStats([], new Date(2026, 9, 12));
    expect(s).toMatchObject({ currentStreak: 0, longestStreak: 0, totalWorkouts: 0, totalReps: 0 });
  });

  it('streak 3 hari berurutan termasuk hari ini', () => {
    const now = new Date(2026, 9, 12); // Senin 12 Okt 2026
    const sessions = [sess('2026-10-10'), sess('2026-10-11'), sess('2026-10-12')];
    const s = computeUserStats(sessions, now);
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(3);
    expect(s.totalWorkouts).toBe(3);
  });

  it('toleransi: belum latihan hari ini -> streak dari kemarin', () => {
    const now = new Date(2026, 9, 12);
    const sessions = [sess('2026-10-10'), sess('2026-10-11')];
    expect(computeUserStats(sessions, now).currentStreak).toBe(2);
  });

  it('streak putus -> current 1, longest tetap 3', () => {
    const now = new Date(2026, 9, 12);
    const sessions = [sess('2026-10-05'), sess('2026-10-06'), sess('2026-10-07'), sess('2026-10-12')];
    const s = computeUserStats(sessions, now);
    expect(s.currentStreak).toBe(1);
    expect(s.longestStreak).toBe(3);
  });

  it('sesi tidak selesai tidak dihitung', () => {
    const now = new Date(2026, 9, 12);
    const bad: WorkoutSession = { ...sess('2026-10-12'), isCompleted: false };
    expect(computeUserStats([bad], now).totalWorkouts).toBe(0);
    expect(computeUserStats([bad], now).currentStreak).toBe(0);
  });

  it('totalReps tidak mencampur detik Plank ke satuan rep', () => {
    const now = new Date(2026, 9, 12);
    const sessions = [sess('2026-10-12', 10, 'PUSH_UP'), sess('2026-10-12', 30, 'PLANK')];
    expect(computeUserStats(sessions, now).totalReps).toBe(10);
  });
});

describe('weeklyBreakdown', () => {
  it('7 entri, hari ini terakhir', () => {
    const now = new Date(2026, 9, 12);
    const w = weeklyBreakdown([sess('2026-10-12'), sess('2026-10-12')], now);
    expect(w).toHaveLength(7);
    expect(w[6]?.date).toBe('2026-10-12');
    expect(w[6]?.count).toBe(2);
    expect(w[0]?.count).toBe(0);
  });
});

describe('computeWeeklyProgress', () => {
  const now = new Date(2026, 9, 12);

  it('menghitung sesi 7 hari terakhir terhadap target', () => {
    const sessions = [sess('2026-10-06'), sess('2026-10-12'), sess('2026-10-11'), sess('2026-10-01')];
    const w = computeWeeklyProgress(sessions, 3, now);
    expect(w.count).toBe(3);
    expect(w.target).toBe(3);
    expect(w.completed).toBe(true);
    expect(w.remaining).toBe(0);
    expect(w.progress).toBe(1);
    expect(w.weekStart).toBe('2026-10-06');
    expect(w.weekEnd).toBe('2026-10-12');
  });

  it('membatasi target 1..14 dan memberi sisa', () => {
    expect(computeWeeklyProgress([], 0, now).target).toBe(1);
    expect(computeWeeklyProgress([], 999, now).target).toBe(14);
    const w = computeWeeklyProgress([sess('2026-10-12')], 5, now);
    expect(w.completed).toBe(false);
    expect(w.remaining).toBe(4);
    expect(w.progress).toBeCloseTo(0.2);
  });
});

describe('achievements', () => {
  it('lencana streak 3/7/30 memakai streak terpanjang', () => {
    const sessions = Array.from({ length: 30 }, (_, i) => sess(`2026-09-${String(i + 1).padStart(2, '0')}`));
    const badges = computeAchievements(sessions);
    expect(badges.find((b) => b.id === 'STREAK_3')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'STREAK_7')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'STREAK_30')?.unlocked).toBe(true);
  });

  it('lencana belum terbuka tanpa data', () => {
    expect(computeAchievements([]).every((b) => !b.unlocked)).toBe(true);
  });

  it('rekor rep terbanyak mengabaikan Plank dan sesi tidak selesai', () => {
    const sessions = [
      sess('2026-10-12', 12),
      sess('2026-10-11', 8),
      sess('2026-10-10', 30, 'PLANK'),
      { ...sess('2026-10-09', 99), isCompleted: false },
    ];
    expect(maxSingleSessionReps(sessions)).toBe(12);
    const badge = computeAchievements(sessions).find((b) => b.id === 'REP_RECORD');
    expect(badge?.unlocked).toBe(true);
    expect(badge?.value).toBe(12);
  });

  it('isNewRepRecord true hanya kalau melampaui rekor sebelumnya', () => {
    const current = sess('2026-10-12', 13);
    const previous = [sess('2026-10-11', 12), sess('2026-10-10', 99, 'PLANK')];
    expect(isNewRepRecord(current, previous)).toBe(true);
    expect(isNewRepRecord(current, [...previous, sess('2026-10-09', 13)])).toBe(false);
    expect(isNewRepRecord(sess('2026-10-12', 0, 'PUSH_UP'), previous)).toBe(false);
    expect(isNewRepRecord(sess('2026-10-12', 99, 'PLANK'), previous)).toBe(false);
  });
});
