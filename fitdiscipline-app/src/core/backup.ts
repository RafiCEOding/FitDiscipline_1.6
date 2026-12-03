import type { DayOfWeek, Exercise, Schedule, WorkoutSession } from '../domain/model';

export const BACKUP_APP = 'FitDiscipline';
export const BACKUP_VERSION = 1;

export interface ExerciseTargetBackup {
  id: string;
  targetSets: number;
  targetReps: number;
}

export interface BackupPayloadV1 {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  workoutSessions: WorkoutSession[];
  schedules: Schedule[];
  exerciseTargets: ExerciseTargetBackup[];
}

export interface BackupMergePlan {
  sessionsToAdd: WorkoutSession[];
  sessionsSkipped: number;
  schedulesToPut: Schedule[];
  schedulesAdded: number;
  schedulesUpdated: number;
  targets: ExerciseTargetBackup[];
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`Backup tidak valid: ${message}`);
}

function readString(record: JsonRecord, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readNumber(record: JsonRecord, key: string): number {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
}

function readBoolean(record: JsonRecord, key: string, fallback = false): boolean {
  const value = record[key];
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1') return true;
  if (value === 0 || value === '0') return false;
  return fallback;
}

function readTimestamp(record: JsonRecord, key: string): number {
  const value = readNumber(record, key);
  return Number.isFinite(value) && value > 0 ? value : Date.now();
}

function requireId(record: JsonRecord, key: string): string {
  const value = readString(record, key);
  if (!value) fail(`field "${key}" wajib diisi`);
  return value;
}

function requireInteger(record: JsonRecord, key: string, min: number, max: number): number {
  const value = readNumber(record, key);
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(`field "${key}" harus bilangan bulat ${min}-${max}`);
  }
  return value;
}

function normalizeSession(raw: unknown, index: number): WorkoutSession {
  if (!isRecord(raw)) fail(`workoutSessions[${index}] harus objek`);

  const clientUuid = readString(raw, 'clientUuid') || readString(raw, 'id');
  if (!clientUuid) fail(`workoutSessions[${index}] tanpa id/clientUuid`);

  const exerciseId = readString(raw, 'exerciseId') || readString(raw, 'exercise_name');
  if (!exerciseId) fail(`workoutSessions[${index}] tanpa exerciseId`);

  const date = readString(raw, 'date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    fail(`workoutSessions[${index}].date harus YYYY-MM-DD`);
  }

  return {
    id: readString(raw, 'id') || clientUuid,
    exerciseId,
    date,
    completedReps: requireInteger(raw, 'completedReps', 0, 1_000_000),
    completedSets: requireInteger(raw, 'completedSets', 0, 10_000),
    durationSeconds: requireInteger(raw, 'durationSeconds', 0, 10_000_000),
    isCompleted: readBoolean(raw, 'isCompleted', true),
    clientUuid,
    pendingSync: readBoolean(raw, 'pendingSync', false),
    isDemo: readBoolean(raw, 'isDemo', false),
    updatedAt: readTimestamp(raw, 'updatedAt'),
    createdAt: readTimestamp(raw, 'createdAt'),
  };
}

function normalizeSchedule(raw: unknown, index: number): Schedule {
  if (!isRecord(raw)) fail(`schedules[${index}] harus objek`);

  return {
    id: requireId(raw, 'id'),
    exerciseId: requireId(raw, 'exerciseId'),
    dayOfWeek: requireInteger(raw, 'dayOfWeek', 0, 6) as DayOfWeek,
    hour: requireInteger(raw, 'hour', 0, 23),
    minute: requireInteger(raw, 'minute', 0, 59),
    isEnabled: readBoolean(raw, 'isEnabled', true),
    createdAt: readTimestamp(raw, 'createdAt'),
  };
}

function normalizeTarget(raw: unknown, index: number): ExerciseTargetBackup {
  if (!isRecord(raw)) fail(`exerciseTargets[${index}] harus objek`);

  return {
    id: requireId(raw, 'id'),
    targetSets: requireInteger(raw, 'targetSets', 1, 10),
    targetReps: requireInteger(raw, 'targetReps', 1, 600),
  };
}

export function createBackupPayload(
  sessions: readonly WorkoutSession[],
  schedules: readonly Schedule[],
  exercises: readonly Exercise[],
): BackupPayloadV1 {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    workoutSessions: sessions.map((session) => ({ ...session })),
    schedules: schedules.map((schedule) => ({ ...schedule })),
    exerciseTargets: exercises.map((exercise) => ({
      id: exercise.id,
      targetSets: exercise.targetSets,
      targetReps: exercise.targetReps,
    })),
  };
}

export function parseBackupPayload(text: string): BackupPayloadV1 {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail('file bukan JSON yang valid');
  }

  if (!isRecord(raw)) fail('isi file harus objek JSON');
  if (raw.app !== BACKUP_APP) fail(`app harus "${BACKUP_APP}"`);
  if (raw.version !== BACKUP_VERSION) fail(`versi backup tidak didukung (butuh ${BACKUP_VERSION})`);
  if (!Array.isArray(raw.workoutSessions)) fail('workoutSessions harus array');
  if (!Array.isArray(raw.schedules)) fail('schedules harus array');
  if (!Array.isArray(raw.exerciseTargets)) fail('exerciseTargets harus array');

  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: readString(raw, 'exportedAt') || new Date().toISOString(),
    workoutSessions: raw.workoutSessions.map(normalizeSession),
    schedules: raw.schedules.map(normalizeSchedule),
    exerciseTargets: raw.exerciseTargets.map(normalizeTarget),
  };
}

export function planBackupMerge(
  payload: BackupPayloadV1,
  existingSessions: readonly WorkoutSession[],
  existingSchedules: readonly Schedule[],
): BackupMergePlan {
  const sessionKeys = new Set<string>();
  for (const session of existingSessions) {
    sessionKeys.add(session.id);
    sessionKeys.add(session.clientUuid);
  }

  const sessionsToAdd: WorkoutSession[] = [];
  let sessionsSkipped = 0;
  for (const session of payload.workoutSessions) {
    if (sessionKeys.has(session.id) || sessionKeys.has(session.clientUuid)) {
      sessionsSkipped += 1;
      continue;
    }
    sessionKeys.add(session.id);
    sessionKeys.add(session.clientUuid);
    sessionsToAdd.push(session);
  }

  const existingScheduleIds = new Set(existingSchedules.map((schedule) => schedule.id));
  let schedulesAdded = 0;
  let schedulesUpdated = 0;
  for (const schedule of payload.schedules) {
    if (existingScheduleIds.has(schedule.id)) schedulesUpdated += 1;
    else schedulesAdded += 1;
  }

  return {
    sessionsToAdd,
    sessionsSkipped,
    schedulesToPut: payload.schedules.map((schedule) => ({ ...schedule })),
    schedulesAdded,
    schedulesUpdated,
    targets: payload.exerciseTargets.map((target) => ({ ...target })),
  };
}
