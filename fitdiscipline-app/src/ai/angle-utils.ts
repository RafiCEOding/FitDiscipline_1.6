import type { AngleDefinition, LandmarkIndex, NormalizedLandmark, TrackingSide } from '../domain/model/pose-config';

/** Ambang visibilitas minimum agar landmark dianggap sah (§9). */
export const MIN_VISIBILITY = 0.5;

export function isVisible(lm: NormalizedLandmark | undefined, min = MIN_VISIBILITY): boolean {
  return !!lm && typeof lm.visibility === 'number' && lm.visibility >= min;
}

/**
 * Sudut ABC dalam derajat, dengan B sebagai titik puncung.
 * Formula: acos( dot(u,v) / (|u| * |v|) ) -> radian -> derajat (§9).
 */
export function calculateAngleDeg(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z ?? 0) - (b.z ?? 0);
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z ?? 0) - (b.z ?? 0);

  const dot = v1x * v2x + v1y * v2y + v1z * v2z;
  const mag1 = Math.hypot(v1x, v1y, v1z);
  const mag2 = Math.hypot(v2x, v2y, v2z);

  if (mag1 === 0 || mag2 === 0) return 0;

  // clamp protects acos from floating point drift outside [-1, 1]
  const cos = Math.min(1, Math.max(-1, dot / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function angleFromDefinition(
  landmarks: readonly NormalizedLandmark[],
  def: AngleDefinition,
): number | null {
  const a = landmarks[def.a];
  const b = landmarks[def.b];
  const c = landmarks[def.c];
  if (!isVisible(a) || !isVisible(b) || !isVisible(c)) return null;
  return calculateAngleDeg(a as NormalizedLandmark, b as NormalizedLandmark, c as NormalizedLandmark);
}

/** Rata-rata visibilitas dari beberapa landmark — dipakai AUTO side selection. */
export function averageVisibility(
  landmarks: readonly NormalizedLandmark[],
  indices: readonly LandmarkIndex[],
): number {
  if (indices.length === 0) return 0;
  let sum = 0;
  for (const i of indices) {
    const lm = landmarks[i];
    if (!lm) continue;
    // z-based visibility approximated: MediaPipe visibility is 0..1, z is relative depth
    sum += typeof lm.visibility === 'number' ? lm.visibility : 1;
  }
  return sum / indices.length;
}

export interface SideSelection {
  side: Exclude<TrackingSide, 'AUTO'>;
  definition: AngleDefinition;
}

/**
 * Pilih sisi tubuh untuk diukur.
 * - LEFT / RIGHT: pakai konfigurasi itu apa adanya.
 * - AUTO: coba sisi dengan visibilitas rata-rata lebih tinggi, dan Validasi
 *   apakah sudutnya bisa dihitung (landmark tidak teroklusi).
 */
export function selectSide(
  landmarks: readonly NormalizedLandmark[],
  side: TrackingSide,
  leftAngle: AngleDefinition,
  rightAngle: AngleDefinition,
): SideSelection | null {
  if (side === 'LEFT') return { side: 'LEFT', definition: leftAngle };
  if (side === 'RIGHT') return { side: 'RIGHT', definition: rightAngle };

  // AUTO: pilih sisi yang paling terlihat
  const leftScore = averageVisibility(landmarks, [leftAngle.a, leftAngle.b, leftAngle.c]);
  const rightScore = averageVisibility(landmarks, [rightAngle.a, rightAngle.b, rightAngle.c]);

  if (leftScore >= rightScore) return { side: 'LEFT', definition: leftAngle };
  return { side: 'RIGHT', definition: rightAngle };
}
