/** Index landmark Pose Landmarker (33 titik, MediaPipe BlazePose). */
export const Landmark = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

export type LandmarkIndex = (typeof Landmark)[keyof typeof Landmark];

/** Titik tengah yang dipakai form check (badan lurus). */
export const LandmarkPair = {
  SHOULDER_HIP_ANKLE_LEFT: [Landmark.LEFT_SHOULDER, Landmark.LEFT_HIP, Landmark.LEFT_ANKLE],
  SHOULDER_HIP_ANKLE_RIGHT: [Landmark.RIGHT_SHOULDER, Landmark.RIGHT_HIP, Landmark.RIGHT_ANKLE],
} as const;

export type TrackingSide = 'LEFT' | 'RIGHT' | 'AUTO';

/**
 * Posisi kamera relatif terhadap tubuh.
 *   - SIDE  : HP di samping badan (tampilan samping), default lama.
 *   - FRONT : HP berdiri di depan badan menghadap pengguna (tampilan depan).
 * Varian FRONT hanya tersedia bila registry olahraga menyediakannya.
 */
export type PoseView = 'SIDE' | 'FRONT';

export const ALL_POSE_VIEWS: readonly PoseView[] = ['SIDE', 'FRONT'];

export function isPoseView(value: unknown): value is PoseView {
  return value === 'SIDE' || value === 'FRONT';
}

/**
 * Satu set landmark untuk satu sisi tubuh, dalam koordinat ternormalisasi.
 * `visibility` dipakai untuk filter confidence (§9).
 */
export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** Definisi sudut utama: titik A-B-C (puncak di B). */
export interface AngleDefinition {
  a: LandmarkIndex;
  b: LandmarkIndex;
  c: LandmarkIndex;
}

export interface FormCheckConfig {
  /** Landmark DBF untuk memeriksa postur (mis. badan lurus). */
  points: readonly LandmarkIndex[];
  /** Toleransi dari sudut ideal, dalam derajat. */
  toleranceDeg: number;
  /** Sudut ideal yang diharapkan. */
  idealDeg: number;
}

/**
 * Konfigurasi deteksi pose untuk satu (olahraga + posisi kamera).
 * Metadata olahraga (nama, ikon, target, tips, tipe hitung) ada di
 * exercise-registry.ts; di sini hanya parameter yang dipakai mesin hitung.
 *
 * `upIsSmallAngle` adalah FLAG ARAH yang membedakan push-up dari sit-up:
 *   - push-up: lengan lurus = sudut BESAR (160) = posisi ATAS  -> false
 *   - sit-up : badan bangkit = sudut KECIL (95) = posisi ATAS   -> true
 * Tanpa flag ini, logika threshold menjadi ambigu (bug pseudocode native §6.6).
 */
export interface PoseConfig {
  readonly view: PoseView;
  readonly primaryAngle: AngleDefinition;
  /** Landmark pasangan sisi kiri untuk sudut utama. */
  readonly leftAngle: AngleDefinition;
  /** Landmark pasangan sisi kanan untuk sudut utama. */
  readonly rightAngle: AngleDefinition;
  readonly upThresholdDeg: number;
  readonly downThresholdDeg: number;
  readonly hysteresisDeg: number;
  readonly minFramesPerState: number;
  readonly upIsSmallAngle: boolean;
  readonly landmarkSide: TrackingSide;
  readonly formCheck?: FormCheckConfig;
}
