import { describe, expect, it } from 'vitest';
import { HoldClock } from '../src/ai/hold-clock';
import { HoldEngine } from '../src/ai/hold-engine';
import { getExercise, resolveExerciseConfig } from '../src/domain/model/exercise-registry';
import { PLANK_CONFIG, buildLandmarksWithAngle, occlude } from './helpers/landmarks';

/** EMA dimatikan agar batas threshold/hysteresis deterministik. */
function engineNoSmoothing(): HoldEngine {
  return new HoldEngine(PLANK_CONFIG, { emaAlpha: 1 });
}

describe('HoldEngine - PLANK', () => {
  it('form valid saat bahu-pinggul-pergelangan kaki lurus (~180°)', () => {
    const engine = engineNoSmoothing();
    const res = engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 178));
    expect(res.formValid).toBe(true);
    expect(res.lastAngleDeg).toBeCloseTo(178, 0);
    expect(res.repCount).toBe(0);
  });

  it('form rusak saat pinggul turun (sudut jauh di bawah toleransi)', () => {
    const engine = engineNoSmoothing();
    const res = engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 120));
    expect(res.formValid).toBe(false);
  });

  it('hysteresis: 155° masih valid setelah form baik, 140° memutus timer', () => {
    const engine = engineNoSmoothing();
    expect(engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 178)).formValid).toBe(true);
    // Masuk valid di >=160; keluar valid di <150. 155 masih ditahan.
    expect(engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 155)).formValid).toBe(true);
    expect(engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 140)).formValid).toBe(false);
  });

  it('landmark tak terlihat -> sudut null dan formValid false', () => {
    const engine = engineNoSmoothing();
    let hidden = occlude(buildLandmarksWithAngle(PLANK_CONFIG, 178), PLANK_CONFIG.leftAngle.b);
    hidden = occlude(hidden, PLANK_CONFIG.rightAngle.b);
    const res = engine.processLandmarks(hidden);
    expect(res.lastAngleDeg).toBeNull();
    expect(res.formValid).toBe(false);
  });

  it('resetForNewSet mengulang status form (tidak mewarisi valid lama)', () => {
    const engine = engineNoSmoothing();
    engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 178));
    engine.resetForNewSet();
    expect(engine.processLandmarks(buildLandmarksWithAngle(PLANK_CONFIG, 120)).formValid).toBe(false);
  });

  it('config Plank: durasi, target 3 x 30 detik, sudut bahu-pinggul-kaki', () => {
    const cfg = resolveExerciseConfig('PLANK');
    expect(cfg.formCheck?.idealDeg).toBe(180);
    expect(cfg.formCheck?.toleranceDeg).toBe(20);
    expect(cfg.leftAngle).toEqual({ a: 11, b: 23, c: 27 });
    expect(cfg.rightAngle).toEqual({ a: 12, b: 24, c: 28 });

    const def = getExercise('PLANK');
    expect(def?.countType).toBe('duration');
    expect(def?.defaultTargetSets).toBe(3);
    expect(def?.defaultTargetValue).toBe(30);
  });
});

describe('HoldClock (timer hanya saat form valid)', () => {
  it('tidak maju saat form rusak', () => {
    const clock = new HoldClock(3);
    expect(clock.tick(false)).toBe(false);
    expect(clock.currentSeconds).toBe(0);
    expect(clock.tick(true)).toBe(false);
    expect(clock.currentSeconds).toBe(1);
  });

  it('berhenti saat form rusak lalu lanjut lagi sampai target', () => {
    const clock = new HoldClock(3);
    clock.tick(true);
    clock.tick(true);
    expect(clock.currentSeconds).toBe(2);

    clock.tick(false);
    expect(clock.currentSeconds).toBe(2);

    expect(clock.tick(true)).toBe(true);
    expect(clock.currentSeconds).toBe(3);
    expect(clock.isComplete).toBe(true);
  });

  it('reset mengulang hitungan set', () => {
    const clock = new HoldClock(3);
    clock.tick(true);
    clock.tick(true);
    clock.reset();
    expect(clock.currentSeconds).toBe(0);
    expect(clock.isComplete).toBe(false);
  });
});
