import { describe, expect, it } from 'vitest';
import { computeUserStats, weeklyBreakdown } from '../src/data/stats';
import type { WorkoutSession } from '../src/domain/model';

function sess(date: string, reps = 10): WorkoutSession {
  return {
    id: `${date}-${reps}-${Math.random()}`,
    exerciseId: 'PUSH_UP',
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
