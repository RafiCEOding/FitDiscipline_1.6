import type { WorkoutSession } from '../domain/model';

interface DemoSeed {
  daysAgo: number;
  exerciseId: string;
  completedReps: number;
  completedSets: number;
  durationSeconds: number;
}

const DEMO_SEEDS: DemoSeed[] = [
  { daysAgo: 0, exerciseId: 'PUSH_UP', completedReps: 30, completedSets: 3, durationSeconds: 200 },
  { daysAgo: 0, exerciseId: 'SQUAT', completedReps: 24, completedSets: 3, durationSeconds: 180 },
  { daysAgo: 1, exerciseId: 'SIT_UP', completedReps: 30, completedSets: 3, durationSeconds: 160 },
  { daysAgo: 1, exerciseId: 'PLANK', completedReps: 90, completedSets: 3, durationSeconds: 210 },
  { daysAgo: 2, exerciseId: 'PUSH_UP', completedReps: 25, completedSets: 3, durationSeconds: 170 },
  { daysAgo: 3, exerciseId: 'SQUAT', completedReps: 20, completedSets: 2, durationSeconds: 140 },
  { daysAgo: 5, exerciseId: 'SIT_UP', completedReps: 20, completedSets: 2, durationSeconds: 110 },
];

function isoOf(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isDemoSession(session: WorkoutSession): boolean {
  return session.isDemo === true;
}

export function buildDemoSessions(now: Date = new Date()): WorkoutSession[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  return DEMO_SEEDS.map((seed, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - seed.daysAgo);
    const iso = isoOf(date);
    const timestamp = date.getTime() + index * 1000;
    const id = `demo-${iso}-${index}`;
    return {
      id,
      exerciseId: seed.exerciseId,
      date: iso,
      completedReps: seed.completedReps,
      completedSets: seed.completedSets,
      durationSeconds: seed.durationSeconds,
      isCompleted: true,
      clientUuid: id,
      pendingSync: false,
      isDemo: true,
      updatedAt: timestamp,
      createdAt: timestamp,
    };
  });
}
