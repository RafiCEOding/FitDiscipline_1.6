import type { NormalizedLandmark, PoseConfig } from '../../src/domain/model/pose-config';
import { Landmark } from '../../src/domain/model/pose-config';
import { resolveExerciseConfig } from '../../src/domain/model/exercise-registry';

/**
 * Bangun 33 landmark sintetis dengan satu sudut target pada pasangan tertentu.
 *
 * Strategi: tempatkan titik A dan C sehingga keduanya membentuk sudut `deg`
 * terhadap B. B di titik tengah, A ke kiri-atas, C ke kanan-atas, dengan
 * panjang vektor sama (1.0). Sudut di antara dua vektor = `deg`.
 */
export function buildLandmarksWithAngle(
  config: PoseConfig,
  deg: number,
  side: 'LEFT' | 'RIGHT' = 'LEFT',
): NormalizedLandmark[] {
  const def = side === 'LEFT' ? config.leftAngle : config.rightAngle;
  const lm: NormalizedLandmark[] = [];

  for (let i = 0; i < 33; i += 1) {
    lm.push({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 });
  }

  // B di tengah
  lm[def.b] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };

  // Sudut antara vektor B->A dan B->C = deg.
  // Ambil A di kiri (180°), C di kiri + deg.
  const rad = (deg * Math.PI) / 180;
  const half = Math.atan2(Math.sin(rad), 1 + Math.cos(rad)); // setengah sudut dari sumbu -x

  // A: arah 180° (menunjuk ke -x)
  const aAngle = Math.PI;
  // C: berputar sebesar `deg` dari arah A
  const cAngle = aAngle - rad;

  const R = 0.2;
  lm[def.a] = {
    x: 0.5 + R * Math.cos(aAngle),
    y: 0.5 + R * Math.sin(aAngle),
    z: 0,
    visibility: 0.95,
  };
  lm[def.c] = {
    x: 0.5 + R * Math.cos(cAngle),
    y: 0.5 + R * Math.sin(cAngle),
    z: 0,
    visibility: 0.95,
  };

  // JANGAN menimpa landmark sudut dengan nilai dummy: pada Push-Up, landmark
  // `a` (LEFT_SHOULDER = 11) juga dipakai form check, sehingga penulisan ulang
  // akan membuat A == B == C dan sudut selalu 0.
  void half;
  return lm;
}

/** Salin landmark dengan landmark tertentu sengaja tak terlihat (oklusi). */
export function occlude(landmarks: NormalizedLandmark[], index: number): NormalizedLandmark[] {
  const copy: NormalizedLandmark[] = landmarks.map((l) => ({ ...l }));
  const target = copy[index];
  if (target) {
    target.visibility = 0.1;
  }
  return copy;
}

/** Landskap "buram" untuk uji filter confidence. */
export function allLowVisibility(): NormalizedLandmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
}

export const PUSH_UP_CONFIG = resolveExerciseConfig('PUSH_UP', 'SIDE');
export const PUSH_UP_FRONT_CONFIG = resolveExerciseConfig('PUSH_UP', 'FRONT');
export const SIT_UP_CONFIG = resolveExerciseConfig('SIT_UP', 'SIDE');
export const SQUAT_CONFIG = resolveExerciseConfig('SQUAT', 'SIDE');
export const PLANK_CONFIG = resolveExerciseConfig('PLANK', 'SIDE');
export { Landmark };
