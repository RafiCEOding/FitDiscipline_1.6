import {
  Landmark,
  LandmarkPair,
  type PoseConfig,
  type PoseView,
} from './pose-config';

/** Tipe penghitungan: repetisi atau durasi (mis. Plank). */
export type CountType = 'rep' | 'duration';

/**
 * Satu entri registry = satu olahraga. Semua yang dibutuhkan UI, database,
 * dan mesin hitung didefinisikan di sini. Menambah olahraga baru cukup
 * menambah satu entri (beserta pose config per posisi kamera).
 */
export interface ExerciseDefinition {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly countType: CountType;
  /** Posisi kamera yang disarankan saat olahraga dipilih. */
  readonly cameraView: PoseView;
  /** Instruksi penempatan HP per posisi kamera. */
  readonly cameraTips: { readonly SIDE: string; readonly FRONT?: string };
  readonly formTips: string;
  readonly defaultTargetSets: number;
  /** Rep per set (countType 'rep') atau detik per set (countType 'duration'). */
  readonly defaultTargetValue: number;
  /** Config deteksi per posisi kamera; FRONT opsional. */
  readonly views: Readonly<Partial<Record<PoseView, PoseConfig>>>;
}

const PUSH_UP_SIDE: PoseConfig = {
  view: 'SIDE',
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
};

const SIT_UP_SIDE: PoseConfig = {
  view: 'SIDE',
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
};

/**
 * Varian Push-Up tampak DEPAN (HP berdiri di depan badan menghadap pengguna).
 *
 * Logika hitung tetap memakai sudut siku (bahu–siku–pergelangan), sama seperti
 * mode samping, tetapi nilai sudut yang terbaca dari depan berbeda karena
 * lengan terproyeksi menyusut terhadap kamera. Threshold di bawah adalah
 * NILAI AWAL — wajib dikalibrasi ulang di HP nyata memakai angka sudut live
 * yang tampil di HUD workout. Sisi tubuh dipilih otomatis (AUTO).
 */
const PUSH_UP_FRONT: PoseConfig = {
  view: 'FRONT',
  primaryAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_ELBOW, c: Landmark.LEFT_WRIST },
  leftAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_ELBOW, c: Landmark.LEFT_WRIST },
  rightAngle: { a: Landmark.RIGHT_SHOULDER, b: Landmark.RIGHT_ELBOW, c: Landmark.RIGHT_WRIST },
  upThresholdDeg: 155,
  downThresholdDeg: 130,
  // Hysteresis lebih lebar: sudut dari depan lebih berisik (z MediaPipe).
  hysteresisDeg: 12,
  minFramesPerState: 5,
  upIsSmallAngle: false,
  landmarkSide: 'AUTO',
};

const pushUp: ExerciseDefinition = {
  id: 'PUSH_UP',
  name: 'Push-Up',
  icon: '💪',
  countType: 'rep',
  cameraView: 'SIDE',
  cameraTips: {
    SIDE: 'Letakkan HP di samping tubuh agar seluruh badan terlihat.',
    FRONT: 'Berdirikan HP di depan badan menghadap pengguna; pastikan dada dan kedua lengan terlihat.',
  },
  formTips: 'Jaga badan dan pinggul lurus; turun sampai siku ±90°, lalu naik sampai lengan lurus.',
  defaultTargetSets: 3,
  defaultTargetValue: 10,
  views: { SIDE: PUSH_UP_SIDE, FRONT: PUSH_UP_FRONT },
};

const SQUAT_SIDE: PoseConfig = {
  view: 'SIDE',
  primaryAngle: { a: Landmark.LEFT_HIP, b: Landmark.LEFT_KNEE, c: Landmark.LEFT_ANKLE },
  leftAngle: { a: Landmark.LEFT_HIP, b: Landmark.LEFT_KNEE, c: Landmark.LEFT_ANKLE },
  rightAngle: { a: Landmark.RIGHT_HIP, b: Landmark.RIGHT_KNEE, c: Landmark.RIGHT_ANKLE },
  // Berdiri = lutut lurus = sudut BESAR (posisi ATAS); jongkok = sudut KECIL.
  upThresholdDeg: 160,
  downThresholdDeg: 95,
  hysteresisDeg: 10,
  minFramesPerState: 5,
  upIsSmallAngle: false,
  landmarkSide: 'AUTO',
};

const squat: ExerciseDefinition = {
  id: 'SQUAT',
  name: 'Squat',
  icon: '🦵',
  countType: 'rep',
  cameraView: 'SIDE',
  cameraTips: {
    SIDE: 'Letakkan HP di samping tubuh dan jauhkan hingga seluruh badan (kepala sampai kaki) terlihat.',
  },
  formTips: 'Buka kaki selebar bahu; dorong pinggul ke belakang, tekuk lutut sampai paha sejajar lantai, lalu berdiri tegak.',
  defaultTargetSets: 3,
  defaultTargetValue: 12,
  views: { SIDE: SQUAT_SIDE },
};

const PLANK_SIDE: PoseConfig = {
  view: 'SIDE',
  primaryAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_HIP, c: Landmark.LEFT_ANKLE },
  leftAngle: { a: Landmark.LEFT_SHOULDER, b: Landmark.LEFT_HIP, c: Landmark.LEFT_ANKLE },
  rightAngle: { a: Landmark.RIGHT_SHOULDER, b: Landmark.RIGHT_HIP, c: Landmark.RIGHT_ANKLE },
  // HoldEngine memakai formCheck, bukan zona up/down. Nilai ini hanya
  // metadata agar bentuk PoseConfig tetap konsisten.
  upThresholdDeg: 160,
  downThresholdDeg: 90,
  hysteresisDeg: 10,
  minFramesPerState: 5,
  upIsSmallAngle: false,
  landmarkSide: 'AUTO',
  formCheck: {
    points: [...LandmarkPair.SHOULDER_HIP_ANKLE_LEFT],
    toleranceDeg: 20,
    idealDeg: 180,
  },
};

const plank: ExerciseDefinition = {
  id: 'PLANK',
  name: 'Plank',
  icon: '⏱️',
  countType: 'duration',
  cameraView: 'SIDE',
  cameraTips: {
    SIDE: 'Letakkan HP di samping tubuh setinggi lantai agar garis bahu–pinggul–pergelangan kaki terlihat.',
  },
  formTips: 'Jaga bahu, pinggul, dan pergelangan kaki dalam satu garis lurus; tahan tanpa menurunkan pinggul.',
  defaultTargetSets: 3,
  defaultTargetValue: 30,
  views: { SIDE: PLANK_SIDE },
};

const sitUp: ExerciseDefinition = {
  id: 'SIT_UP',
  name: 'Sit-Up',
  icon: '🧘',
  countType: 'rep',
  cameraView: 'SIDE',
  cameraTips: {
    SIDE: 'Letakkan HP di samping tubuh agar seluruh badan terlihat.',
  },
  formTips: 'Lutut ditekuk dan kaki menapak; bangkit sampai dada dekat lutut, lalu rebahan kembali.',
  defaultTargetSets: 3,
  defaultTargetValue: 15,
  views: { SIDE: SIT_UP_SIDE },
};

const definitions = {
  PUSH_UP: pushUp,
  SIT_UP: sitUp,
  SQUAT: squat,
  PLANK: plank,
} satisfies Record<string, ExerciseDefinition>;

export const EXERCISE_REGISTRY = definitions;

export type ExerciseId = keyof typeof definitions;

export const ALL_EXERCISE_IDS = Object.keys(definitions) as ExerciseId[];

export function isExerciseId(value: unknown): value is ExerciseId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(definitions, value);
}

export function getExercise(id: string): ExerciseDefinition | undefined {
  return isExerciseId(id) ? definitions[id] : undefined;
}

export function allExercises(): readonly ExerciseDefinition[] {
  return ALL_EXERCISE_IDS.map((id) => definitions[id]);
}

export function exerciseName(id: string): string {
  return getExercise(id)?.name ?? id;
}

export function exerciseIcon(id: string): string {
  return getExercise(id)?.icon ?? '🏋️';
}

/** Satuan tampilan: rep untuk repetisi, detik untuk olahraga durasi. */
export function exerciseCountUnit(id: string): 'rep' | 'detik' {
  return getExercise(id)?.countType === 'duration' ? 'detik' : 'rep';
}

export function cameraTipText(id: string, view: PoseView = 'SIDE'): string {
  const def = getExercise(id);
  if (!def) return '';
  return def.cameraTips[view] ?? def.cameraTips.SIDE;
}

/** Resolusi config deteksi; FRONT yang tidak tersedia otomatis fallback SIDE. */
export function resolveExerciseConfig(id: ExerciseId, view: PoseView = 'SIDE'): PoseConfig {
  const def = definitions[id];
  const selected = def.views[view] ?? def.views[def.cameraView] ?? def.views.SIDE;
  if (!selected) {
    throw new Error(`Konfigurasi pose tidak tersedia untuk ${id} (${view}).`);
  }
  return selected;
}
