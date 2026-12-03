import { describe, expect, it } from 'vitest';
import { buildDemoSessions } from '../src/data/demo-data';
import { computeUserStats, weeklyBreakdown } from '../src/data/stats';

describe('data contoh', () => {
  const now = new Date(2026, 11, 3);

  it('membuat sesi contoh bertanda isDemo dan tidak pending sync', () => {
    const sessions = buildDemoSessions(now);
    expect(sessions).toHaveLength(7);
    expect(sessions.every((session) => session.isDemo === true)).toBe(true);
    expect(sessions.every((session) => session.pendingSync === false)).toBe(true);
    expect(new Set(sessions.map((session) => session.id)).size).toBe(sessions.length);
  });

  it('mengisi streak 4 hari dan grafik 7 hari', () => {
    const sessions = buildDemoSessions(now);
    const stats = computeUserStats(sessions, now);
    expect(stats.currentStreak).toBe(4);
    expect(stats.thisWeekCount).toBe(7);

    const week = weeklyBreakdown(sessions, now);
    expect(week.reduce((total, day) => total + day.count, 0)).toBe(7);
    expect(week.at(-1)?.count).toBe(2);
  });

  it('menyertakan sesi Plank dalam satuan detik', () => {
    const plank = buildDemoSessions(now).find((session) => session.exerciseId === 'PLANK');
    expect(plank?.completedReps).toBe(90);
  });
});
