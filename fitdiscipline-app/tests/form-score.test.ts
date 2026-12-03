import { describe, expect, it } from 'vitest';
import { FormScoreTracker } from '../src/ai/form-score';

describe('FormScoreTracker', () => {
  it('menghitung skor form sebagai proporsi frame valid', () => {
    const tracker = new FormScoreTracker();
    tracker.record(true);
    tracker.record(true);
    tracker.record(false);
    tracker.record(true);
    expect(tracker.score).toBe(75);
    expect(tracker.snapshot()).toEqual({ totalFrames: 4, validFrames: 3, score: 75 });
  });

  it('score 0 tanpa frame dan reset mengosongkan', () => {
    const tracker = new FormScoreTracker();
    expect(tracker.score).toBe(0);
    tracker.record(true);
    tracker.reset();
    expect(tracker.score).toBe(0);
    expect(tracker.snapshot()).toEqual({ totalFrames: 0, validFrames: 0, score: 0 });
  });
});
