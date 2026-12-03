import { describe, expect, it } from 'vitest';
import {
  ALL_EXERCISE_IDS,
  EXERCISE_REGISTRY,
  allExercises,
  cameraTipText,
  exerciseCountUnit,
  getExercise,
  isExerciseId,
  resolveExerciseConfig,
} from '../src/domain/model/exercise-registry';

describe('Exercise Registry', () => {
  it('ID unik dan konsisten dengan key registry', () => {
    const ids = allExercises().map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ALL_EXERCISE_IDS) {
      expect(EXERCISE_REGISTRY[id].id).toBe(id);
    }
  });

  it('setiap entri punya metadata wajib', () => {
    for (const def of allExercises()) {
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.icon.length).toBeGreaterThan(0);
      expect(['rep', 'duration']).toContain(def.countType);
      expect(def.defaultTargetSets).toBeGreaterThan(0);
      expect(def.defaultTargetValue).toBeGreaterThan(0);
      expect(def.cameraTips.SIDE.length).toBeGreaterThan(0);
      expect(def.formTips.length).toBeGreaterThan(0);
      expect(def.views[def.cameraView]).toBeDefined();
    }
  });

  it('setiap view punya config dengan arah threshold yang konsisten', () => {
    for (const def of allExercises()) {
      for (const view of ['SIDE', 'FRONT'] as const) {
        const cfg = def.views[view];
        if (!cfg) continue;
        expect(cfg.view).toBe(view);
        if (cfg.upIsSmallAngle) {
          expect(cfg.upThresholdDeg).toBeLessThan(cfg.downThresholdDeg);
        } else {
          expect(cfg.upThresholdDeg).toBeGreaterThan(cfg.downThresholdDeg);
        }
        expect(cfg.minFramesPerState).toBeGreaterThan(0);
      }
    }
  });

  it('hanya Push-Up yang punya varian FRONT; olahraga lain fallback SIDE', () => {
    expect(getExercise('PUSH_UP')?.views.FRONT).toBeDefined();
    expect(getExercise('SIT_UP')?.views.FRONT).toBeUndefined();
    expect(resolveExerciseConfig('SIT_UP', 'FRONT').view).toBe('SIDE');
  });

  it('isExerciseId menolak ID tak dikenal / bukan string', () => {
    expect(isExerciseId('PUSH_UP')).toBe(true);
    expect(isExerciseId('UNKNOWN')).toBe(false);
    expect(isExerciseId('')).toBe(false);
    expect(isExerciseId(null)).toBe(false);
  });

  it('cameraTipText memakai fallback SIDE bila view tidak tersedia', () => {
    expect(cameraTipText('SIT_UP', 'FRONT')).toBe(cameraTipText('SIT_UP', 'SIDE'));
    expect(cameraTipText('TIDAK_DIKENAL')).toBe('');
  });

  it('satuan tampilan: Plank memakai detik, olahraga rep memakai rep', () => {
    expect(exerciseCountUnit('PLANK')).toBe('detik');
    expect(exerciseCountUnit('PUSH_UP')).toBe('rep');
    expect(exerciseCountUnit('TIDAK_DIKENAL')).toBe('rep');
  });
});
