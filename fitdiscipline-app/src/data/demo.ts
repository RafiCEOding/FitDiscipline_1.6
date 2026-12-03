import { db } from './local/db';
import { buildDemoSessions, isDemoSession } from './demo-data';

export async function countDemoSessions(): Promise<number> {
  return db.workoutSessions.filter(isDemoSession).count();
}

export async function seedDemoData(): Promise<number> {
  const sessions = buildDemoSessions();
  await db.transaction('rw', db.workoutSessions, async () => {
    await db.workoutSessions.filter(isDemoSession).delete();
    await db.workoutSessions.bulkPut(sessions);
  });
  return sessions.length;
}

export async function deleteDemoData(): Promise<number> {
  return db.workoutSessions.filter(isDemoSession).delete();
}
