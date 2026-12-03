import { describe, expect, it } from 'vitest';
import {
  BACKUP_APP,
  BACKUP_VERSION,
  createBackupPayload,
  parseBackupPayload,
  planBackupMerge,
} from '../src/core/backup';
import type { Exercise, Schedule, WorkoutSession } from '../src/domain/model';

const session = (id: string): WorkoutSession => ({
  id,
  exerciseId: 'PUSH_UP',
  date: '2026-01-02',
  completedReps: 10,
  completedSets: 3,
  durationSeconds: 120,
  isCompleted: true,
  clientUuid: id,
  pendingSync: true,
  updatedAt: 1000,
  createdAt: 1000,
});

const schedule = (id: string, hour = 19): Schedule => ({
  id,
  exerciseId: 'SQUAT',
  dayOfWeek: 1,
  hour,
  minute: 30,
  isEnabled: true,
  createdAt: 1000,
});

const exercise: Exercise = {
  id: 'PUSH_UP',
  name: 'Push-Up',
  targetReps: 12,
  targetSets: 4,
  poseType: 'PUSH_UP',
};

describe('backup format', () => {
  it('membuat dan membaca ulang payload', () => {
    const payload = createBackupPayload([session('s1')], [schedule('sch1')], [exercise]);
    const parsed = parseBackupPayload(JSON.stringify(payload));

    expect(parsed.app).toBe(BACKUP_APP);
    expect(parsed.version).toBe(BACKUP_VERSION);
    expect(parsed.workoutSessions).toHaveLength(1);
    expect(parsed.workoutSessions[0]!.id).toBe('s1');
    expect(parsed.schedules[0]!.id).toBe('sch1');
    expect(parsed.exerciseTargets).toEqual([
      { id: 'PUSH_UP', targetSets: 4, targetReps: 12 },
    ]);
  });

  it('menolak JSON rusak dan versi/aplikasi yang salah', () => {
    expect(() => parseBackupPayload('{bukan json')).toThrow(/JSON/);
    expect(() => parseBackupPayload(JSON.stringify({ app: 'Lain', version: 1 }))).toThrow(/app/);
    expect(() => parseBackupPayload(JSON.stringify({ app: BACKUP_APP, version: 99 }))).toThrow(/versi/);
  });

  it('menolak sesi tanpa field wajib', () => {
    const payload = {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      workoutSessions: [{ id: 's1' }],
      schedules: [],
      exerciseTargets: [],
    };
    expect(() => parseBackupPayload(JSON.stringify(payload))).toThrow(/exerciseId/);
  });

  it('mempertahankan penanda isDemo saat impor', () => {
    const demo = { ...session('demo-1'), isDemo: true };
    const payload = createBackupPayload([demo], [], []);
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.workoutSessions[0]!.isDemo).toBe(true);
  });

  it('merge melewati sesi duplikat lalu menambah yang baru', () => {
    const payload = createBackupPayload(
      [session('s1'), session('s2')],
      [schedule('sch1'), schedule('sch2', 20)],
      [exercise],
    );
    const plan = planBackupMerge(payload, [session('s1')], [schedule('sch1')]);

    expect(plan.sessionsToAdd.map((s) => s.id)).toEqual(['s2']);
    expect(plan.sessionsSkipped).toBe(1);
    expect(plan.schedulesAdded).toBe(1);
    expect(plan.schedulesUpdated).toBe(1);
    expect(plan.schedulesToPut).toHaveLength(2);
    expect(plan.targets).toHaveLength(1);
  });
});
