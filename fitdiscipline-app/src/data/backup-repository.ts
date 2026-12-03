import {
  createBackupPayload,
  parseBackupPayload,
  planBackupMerge,
  type BackupPayloadV1,
} from '../core/backup';
import { getExercise } from '../domain/model/exercise-registry';
import { db, seedExercises } from './local/db';

export interface BackupExportResult {
  payload: BackupPayloadV1;
  sessionCount: number;
  scheduleCount: number;
  targetCount: number;
}

export interface BackupImportResult {
  sessionsAdded: number;
  sessionsSkipped: number;
  schedulesAdded: number;
  schedulesUpdated: number;
  targetsApplied: number;
}

export async function createBackupFromDb(): Promise<BackupExportResult> {
  const [sessions, schedules, exercises] = await Promise.all([
    db.workoutSessions.toArray(),
    db.schedules.toArray(),
    seedExercises(),
  ]);
  const payload = createBackupPayload(sessions, schedules, exercises);
  return {
    payload,
    sessionCount: payload.workoutSessions.length,
    scheduleCount: payload.schedules.length,
    targetCount: payload.exerciseTargets.length,
  };
}

export async function importBackupText(text: string): Promise<BackupImportResult> {
  const payload = parseBackupPayload(text);
  const [existingSessions, existingSchedules, exercises] = await Promise.all([
    db.workoutSessions.toArray(),
    db.schedules.toArray(),
    seedExercises(),
  ]);
  const plan = planBackupMerge(payload, existingSessions, existingSchedules);
  const knownIds = new Set(exercises.map((exercise) => exercise.id));
  const knownTargets = new Set<string>();
  let targetsApplied = 0;

  await db.transaction('rw', db.workoutSessions, db.schedules, db.exercises, async () => {
    if (plan.sessionsToAdd.length > 0) {
      await db.workoutSessions.bulkPut(
        plan.sessionsToAdd.map((session) => ({
          ...session,
          pendingSync: session.isDemo !== true,
        })),
      );
    }
    if (plan.schedulesToPut.length > 0) {
      await db.schedules.bulkPut(plan.schedulesToPut);
    }
    for (const target of plan.targets) {
      if (!knownIds.has(target.id) || !getExercise(target.id) || knownTargets.has(target.id)) continue;
      knownTargets.add(target.id);
      const updated = await db.exercises.update(target.id, {
        targetSets: target.targetSets,
        targetReps: target.targetReps,
      });
      if (updated > 0) targetsApplied += 1;
    }
  });

  return {
    sessionsAdded: plan.sessionsToAdd.length,
    sessionsSkipped: plan.sessionsSkipped,
    schedulesAdded: plan.schedulesAdded,
    schedulesUpdated: plan.schedulesUpdated,
    targetsApplied,
  };
}

export async function deleteWorkoutHistory(): Promise<number> {
  const count = await db.workoutSessions.count();
  await db.workoutSessions.clear();
  try {
    sessionStorage.removeItem('fitdiscipline:last-summary');
  } catch {
    // Ringkasan hanya cache sesi terakhir; tidak fatal bila storage diblokir.
  }
  return count;
}
