import { beforeEach, describe, expect, it } from 'vitest';
import { readLastSummary } from '../src/ui/screens/summary-screen';

class MemoryStorage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  });
});

describe('readLastSummary', () => {
  it('membaca rekor baru dan skor form', () => {
    sessionStorage.setItem(
      'fitdiscipline:last-summary',
      JSON.stringify({
        exerciseId: 'PUSH_UP',
        exerciseName: 'Push-Up',
        totalRep: 12,
        sets: 3,
        durationSeconds: 90,
        finishedAt: 1,
        recordNew: true,
        formScore: 82.4,
      }),
    );
    expect(readLastSummary()).toMatchObject({ totalRep: 12, recordNew: true, formScore: 82 });
  });

  it('mengisi default untuk data lama dan membatasi skor', () => {
    sessionStorage.setItem(
      'fitdiscipline:last-summary',
      JSON.stringify({ exerciseName: 'Squat', totalRep: 8 }),
    );
    expect(readLastSummary()).toMatchObject({ recordNew: false, formScore: 0, sets: 0 });
  });
});
