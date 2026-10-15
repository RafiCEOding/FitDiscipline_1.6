import { PoseType, ALL_POSE_TYPES } from './pose-type';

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
 * Konfigurasi pose per olahraga (§6.2).
 *
 * `upIsSmallAngle` adalah FLAG ARAH yang membedakan push-up dari sit-up:
 *   - push-up: lengan lurus = sudut BESAR (160) = posisi ATAS  -> false
 *   - sit-up : badan bangkit = sudut KECIL (95) = posisi ATAS   -> true
 * Tanpa flag ini, logika threshold menjadi ambigu (bug pseudocode native §6.6).
 */
export interface PoseConfig {
  readonly poseType: PoseType;
  readonly displayName: string;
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
  readonly defaultTargetSets: number;
  readonly defaultTargetReps: number;
}

const PUSH_UP: PoseConfig = {
  poseType: PoseType.PUSH_UP,
  displayName: 'Push-Up',
  primaryAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_ELBOW, c: Landmark.LEFT_WRIST },
  leftAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_ELBOW, c: Landmark.LEFT_WRIST },
  rightAngle: { a: Landmark.RIGHT_SHOULDER, b: Landmark.RIGHT_ELBOW, c: Landmark.RIGHT_WRIST },
  upThresholdDeg: 160,
  downThresholdDeg: 90,
  hysteresisDeg: 10,
  minFramesPerState: 5,
  upIsSmallAngle: false,
  landmarkSide: 'AUTO',
  formCheck: {
    points: [...LandmarkPair.SHOULDER_HIP_ANKLE_LEFT],
    toleranceDeg: 15,
    idealDeg: 180,
  },
  defaultTargetSets: 3,
  defaultTargetReps: 10,
};

const SIT_UP: PoseConfig = {
  poseType: PoseType.SIT_UP,
  displayName: 'Sit-Up',
  primaryAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_HIP, c: Landmark.LEFT_KNEE },
  leftAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_HIP, c: Landmark.LEFT_KNEE },
  rightAngle: { a: Landmark.RIGHT_SHOULDER, b: Landmark.RIGHT_HIP, c: Landmark.RIGHT_KNEE },
  // Kalibrasi gaya LUTUT DITEKUK (standar umum): saat rebahan dengan lutut
  // ditekuk + kaki menapak, sudut bahu-pinggul-lutut terbaca ±100° (bukan
  // 150-180° seperti kaki lurus). Maka zona: ATAS ≤82°, BAWAH ≥93°.
  upThresholdDeg: 70,
  downThresholdDeg: 105,
  hysteresisDeg: 12,
  minFramesPerState: 5,
  // Sudut KECIL = posisi ATAS pada sit-up (arah terbalik dari push-up).
  upIsSmallAngle: true,
  landmarkSide: 'AUTO',
  formCheck: {
    points: [Landmark.RIGHT_ANKLE, Landmark.RIGHT_HIP, Landmark.RIGHT_SHOULDER],
    toleranceDeg: 110,
    idealDeg: 70,
  },
  defaultTargetSets: 3,
  defaultTargetReps: 15,
};

const CONFIGS: Readonly<Record<PoseType, PoseConfig>> = {
  [PoseType.PUSH_UP]: PUSH_UP,
  [PoseType.SIT_UP]: SIT_UP,
};

/** PoseConfigResolver: satu-satunya sumber kebenaran threshold per olahraga (§6.1). */
export function resolvePoseConfig(poseType: PoseType): PoseConfig {
  return CONFIGS[poseType];
}

export function allPoseConfigs(): PoseConfig[] {
  return ALL_POSE_TYPES.map((t) => CONFIGS[t]);
}
