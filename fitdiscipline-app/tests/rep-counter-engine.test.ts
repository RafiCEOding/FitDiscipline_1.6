import { describe, expect, it } from 'vitest';
import { RepCounterEngine, RepState, type RepResult } from '../src/ai/rep-counter-engine';
import { calculateAngleDeg } from '../src/ai/angle-utils';
import type { PoseConfig } from '../src/domain/model/pose-config';
import { getExercise, resolveExerciseConfig } from '../src/domain/model/exercise-registry';
import { PUSH_UP_CONFIG, PUSH_UP_FRONT_CONFIG, SIT_UP_CONFIG, SQUAT_CONFIG, buildLandmarksWithAngle, occlude } from './helpers/landmarks';

/** Feed frame dengan sudut sama sebanyak n kali (simulasi 30fps). */
function feedWith(
  engine: RepCounterEngine,
  config: PoseConfig,
  deg: number,
  frames: number,
  side: 'LEFT' | 'RIGHT' = 'LEFT',
) {
  let repJustCompletedSeen = 0;
  let last: RepResult = { repCount: 0, state: RepState.IDLE, lastAngleDeg: null, repJustCompleted: false };
  for (let i = 0; i < frames; i += 1) {
    last = engine.processLandmarks(buildLandmarksWithAngle(config, deg, side));
    if (last.repJustCompleted) repJustCompletedSeen += 1;
  }
  return { last, repJustCompletedSeen };
}

describe('calculateAngleDeg', () => {
  it('menghitung 90 derajat untuk sumbu orthogonal', () => {
    const a = { x: 0, y: 0, z: 0, visibility: 1 };
    const b = { x: 1, y: 0, z: 0, visibility: 1 };
    const c = { x: 1, y: 1, z: 0, visibility: 1 };
    expect(calculateAngleDeg(a, b, c)).toBeCloseTo(90, 5);
  });

  it('menghitung 180 derajat untuk vektor berlawanan arah', () => {
    const a = { x: 0, y: 0, z: 0, visibility: 1 };
    const b = { x: 1, y: 0, z: 0, visibility: 1 };
    const c = { x: 2, y: 0, z: 0, visibility: 1 };
    expect(calculateAngleDeg(a, b, c)).toBeCloseTo(180, 5);
  });

  it('mengembalikan 0 untuk vektor nol (degenerate, tidak crash)', () => {
    const p = { x: 1, y: 1, z: 1, visibility: 1 };
    expect(calculateAngleDeg(p, p, p)).toBe(0);
  });
});

describe('RepCounterEngine - PUSH_UP (UP=160, DOWN=90, arah: sudut besar = ATAS)', () => {
  it('satu siklus push-up lengkap menghasilkan tepat 1 rep', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);

    // Stabil di posisi atas (lengan lurus)
    feedWith(engine, PUSH_UP_CONFIG, 170, 20);
    expect(engine.currentState).toBe(RepState.UP);

    // Turun ke bawah (siku menekuk)
    feedWith(engine, PUSH_UP_CONFIG, 85, 20);
    expect(engine.currentState).toBe(RepState.DOWN);
    expect(engine.currentRepCount).toBe(1);

    // Naik lagi ke atas; rep ke-2 dihitung saat turun lagi
    feedWith(engine, PUSH_UP_CONFIG, 170, 20);
    expect(engine.currentState).toBe(RepState.UP);
    expect(engine.currentRepCount).toBe(1);
  });

  it('tiga siklus penuh menghasilkan 3 rep', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    for (let i = 0; i < 3; i += 1) {
      feedWith(engine, PUSH_UP_CONFIG, 170, 20);
      feedWith(engine, PUSH_UP_CONFIG, 85, 20);
    }
    expect(engine.currentRepCount).toBe(3);
  });

  it('tidak menghitung rep saat hanya turun parsial (tidak pernah capai bawah)', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    feedWith(engine, PUSH_UP_CONFIG, 170, 20);
    feedWith(engine, PUSH_UP_CONFIG, 120, 20);
    expect(engine.currentRepCount).toBe(0);
  });

  it('flag repJustCompleted hanya true pada frame transisi ke bawah', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    feedWith(engine, PUSH_UP_CONFIG, 170, 20);
    const { repJustCompletedSeen } = feedWith(engine, PUSH_UP_CONFIG, 85, 20);
    expect(repJustCompletedSeen).toBe(1);
  });

  it('sisi kanan dapat dipakai eksplisit lewat config landmarkSide', () => {
    const rightOnly: PoseConfig = { ...PUSH_UP_CONFIG, landmarkSide: 'RIGHT' };
    const engine = new RepCounterEngine(rightOnly);
    feedWith(engine, rightOnly, 170, 20, 'RIGHT');
    feedWith(engine, rightOnly, 85, 20, 'RIGHT');
    expect(engine.currentRepCount).toBe(1);
    expect(engine.currentState).toBe(RepState.DOWN);
  });

  it('state stabil: tidak berosilasi setelah mencapai BAWAH', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    feedWith(engine, PUSH_UP_CONFIG, 170, 20);
    feedWith(engine, PUSH_UP_CONFIG, 85, 20);
    const states = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      states.add(engine.processLandmarks(buildLandmarksWithAngle(PUSH_UP_CONFIG, 85)).state);
    }
    expect([...states]).toEqual([RepState.DOWN]);
  });
});

describe('RepCounterEngine - SIT_UP lutut ditekuk (UP=70, DOWN=105, arah: sudut kecil = ATAS)', () => {
  it('satu siklus sit-up lengkap menghasilkan tepat 1 rep (kasus yang dulu cacat)', () => {
    const engine = new RepCounterEngine(SIT_UP_CONFIG);

    // Rebahan lutut ditekuk: sudut ±100-110 = posisi BAWAH (zona ≥93°)
    feedWith(engine, SIT_UP_CONFIG, 110, 20);
    expect(engine.currentState).toBe(RepState.DOWN);

    // Bangkit penuh: sudut KECIL = posisi ATAS (zona ≤82°)
    feedWith(engine, SIT_UP_CONFIG, 50, 20);
    expect(engine.currentState).toBe(RepState.UP);
    expect(engine.currentRepCount).toBe(0);

    // Rebahan lagi = 1 REP
    feedWith(engine, SIT_UP_CONFIG, 110, 20);
    expect(engine.currentRepCount).toBe(1);
    expect(engine.currentState).toBe(RepState.DOWN);
  });

  it('tiga siklus sit-up menghasilkan 3 rep', () => {
    const engine = new RepCounterEngine(SIT_UP_CONFIG);

    // Sit-up dimulai dari posisi BAWAH (rebahan), jadi fase pertama hanya
    // menetapkan posisi awal - belum dihitung sebagai rep. Rep baru selesai
    // ketika kembali ke BAWAH setelah pernah naik ke ATAS. Maka 3 rep butuh
    // 4 fase BAWAH dan 3 fase ATAS.
    feedWith(engine, SIT_UP_CONFIG, 110, 20); // posisi awal (rebahan)
    for (let i = 0; i < 3; i += 1) {
      feedWith(engine, SIT_UP_CONFIG, 50, 20); // bangkit -> ATAS
      feedWith(engine, SIT_UP_CONFIG, 110, 20); // rebahan lagi -> 1 REP
    }
    expect(engine.currentRepCount).toBe(3);
    expect(engine.currentState).toBe(RepState.DOWN);
  });

  it('crunch dangkal tidak dihitung: berhenti di zona netral 82-93°', () => {
    const engine = new RepCounterEngine(SIT_UP_CONFIG);
    feedWith(engine, SIT_UP_CONFIG, 110, 20); // rebahan -> BAWAH
    expect(engine.currentState).toBe(RepState.DOWN);
    feedWith(engine, SIT_UP_CONFIG, 88, 20); // setengah bangkit (netral)
    expect(engine.currentState).toBe(RepState.DOWN);
    feedWith(engine, SIT_UP_CONFIG, 110, 20); // rebahan lagi
    expect(engine.currentRepCount).toBe(0); // bukan rep: ATAS tak terkunci
  });

  it('regresi: sudut kecil harus dianggap ATAS untuk sit-up', () => {
    const engine = new RepCounterEngine(SIT_UP_CONFIG);
    expect(SIT_UP_CONFIG.upIsSmallAngle).toBe(true);
    feedWith(engine, SIT_UP_CONFIG, 60, 20);
    expect(engine.currentState).toBe(RepState.UP);
  });

  it('regresi: logika lama berbasis perbandingan absolut tidak bisa dipakai', () => {
    // Buktikan bahwa threshold push-up (sudut besar = ATAS) tidak bisa
    // direuse untuk sit-up: 160 berarti ATAS pada push-up, BAWAH pada sit-up.
    const pushEngine = new RepCounterEngine(PUSH_UP_CONFIG);
    feedWith(pushEngine, PUSH_UP_CONFIG, 160, 20);
    expect(pushEngine.currentState).toBe(RepState.UP); // 160 besar = ATAS

    const sitEngine = new RepCounterEngine(SIT_UP_CONFIG);
    feedWith(sitEngine, SIT_UP_CONFIG, 160, 20);
    expect(sitEngine.currentState).toBe(RepState.DOWN); // 160 besar = BAWAH
  });
});

describe('RepCounterEngine - SQUAT (UP=160, DOWN=95, arah: sudut besar = ATAS)', () => {
  it('satu siklus squat penuh menghasilkan tepat 1 rep', () => {
    const engine = new RepCounterEngine(SQUAT_CONFIG);

    // Berdiri tegak: lutut lurus (sudut besar = ATAS)
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    expect(engine.currentState).toBe(RepState.UP);

    // Jongkok dalam: lutut menekuk (sudut kecil = BAWAH) -> 1 REP
    feedWith(engine, SQUAT_CONFIG, 85, 20);
    expect(engine.currentState).toBe(RepState.DOWN);
    expect(engine.currentRepCount).toBe(1);

    // Berdiri lagi; rep berikutnya dihitung saat jongkok lagi
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    expect(engine.currentState).toBe(RepState.UP);
    expect(engine.currentRepCount).toBe(1);
  });

  it('tiga siklus penuh menghasilkan 3 rep', () => {
    const engine = new RepCounterEngine(SQUAT_CONFIG);
    for (let i = 0; i < 3; i += 1) {
      feedWith(engine, SQUAT_CONFIG, 175, 20);
      feedWith(engine, SQUAT_CONFIG, 85, 20);
    }
    expect(engine.currentRepCount).toBe(3);
  });

  it('setengah jongkok tidak dihitung: berhenti di zona netral 95-160°', () => {
    const engine = new RepCounterEngine(SQUAT_CONFIG);
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    feedWith(engine, SQUAT_CONFIG, 125, 20);
    expect(engine.currentRepCount).toBe(0);
    expect(engine.currentState).toBe(RepState.UP);
  });

  it('gerakan terlalu cepat tidak dihitung (debounce minFramesPerState)', () => {
    const engine = new RepCounterEngine(SQUAT_CONFIG);
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    expect(engine.currentState).toBe(RepState.UP);

    // Hanya 3 frame di zona bawah (< 5 frame), lalu langsung berdiri lagi.
    feedWith(engine, SQUAT_CONFIG, 85, 3);
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    expect(engine.currentRepCount).toBe(0);
    expect(engine.currentState).toBe(RepState.UP);
  });

  it('landmark lutut tidak terlihat -> sudut null, state tidak maju', () => {
    const engine = new RepCounterEngine(SQUAT_CONFIG);
    feedWith(engine, SQUAT_CONFIG, 175, 20);
    expect(engine.currentState).toBe(RepState.UP);

    // Oklusi lutut KIRI dan KANAN -> tidak ada sisi yang bisa diukur
    let hidden = occlude(buildLandmarksWithAngle(SQUAT_CONFIG, 85), SQUAT_CONFIG.leftAngle.b);
    hidden = occlude(hidden, SQUAT_CONFIG.rightAngle.b);
    const res = engine.processLandmarks(hidden);

    expect(res.lastAngleDeg).toBeNull();
    expect(engine.currentRepCount).toBe(0);
    expect(engine.currentState).toBe(RepState.UP);
  });
});

describe('Anti-false-positive', () => {
  it('hysteresis: sudut di antara dua threshold tidak memicu transisi', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    // 125 = tepat tengah antara UP(160) dan DOWN(90): tidak masuk zona mana pun
    feedWith(engine, PUSH_UP_CONFIG, 125, 30);
    expect(engine.currentRepCount).toBe(0);
    expect(engine.currentState).toBe(RepState.IDLE);
  });

  it('debounce minFramesPerState: 4 frame tidak cukup, 5 frame cukup', () => {
    const cfg = PUSH_UP_CONFIG;
    expect(cfg.minFramesPerState).toBe(5);

    const tooShort = new RepCounterEngine(cfg);
    feedWith(tooShort, cfg, 170, 4);
    expect(tooShort.currentState).not.toBe(RepState.UP);

    const enough = new RepCounterEngine(cfg);
    feedWith(enough, cfg, 170, 5);
    expect(enough.currentState).toBe(RepState.UP);
  });

  it('landmark teroklusi di kedua sisi menghasilkan null, state tidak maju', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    const cfg = PUSH_UP_CONFIG;
    feedWith(engine, cfg, 170, 20);
    expect(engine.currentState).toBe(RepState.UP);

    // Oklusi siku KIRI dan KANAN -> tidak ada sisi yang bisa diukur
    let hidden = occlude(buildLandmarksWithAngle(cfg, 85), cfg.leftAngle.b);
    hidden = occlude(hidden, cfg.rightAngle.b);
    const res = engine.processLandmarks(hidden);

    expect(res.lastAngleDeg).toBeNull();
    expect(res.repCount).toBe(0);
    expect(engine.currentState).toBe(RepState.UP);
  });

  it('seluruh landmark low-visibility menghasilkan null, bukan crash', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
    const res = engine.processLandmarks(lm);
    expect(res.lastAngleDeg).toBeNull();
    expect(res.repCount).toBe(0);
  });

  it('AUTO side tracking memilih sisi yang lebih terlihat', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    expect(PUSH_UP_CONFIG.landmarkSide).toBe('AUTO');

    // Bangun pose di sisi kanan, lalu samarkan sisi kiri sepenuhnya
    const lm = occlude(buildLandmarksWithAngle(PUSH_UP_CONFIG, 170, 'RIGHT'), PUSH_UP_CONFIG.leftAngle.b);
    const res = engine.processLandmarks(lm);
    expect(res.lastAngleDeg).not.toBeNull();
  });
});

describe('Lifecycle engine', () => {
  it('reset() mengulang sesi: rep dan state kembali ke awal', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    const cfg = PUSH_UP_CONFIG;
    feedWith(engine, cfg, 170, 20);
    feedWith(engine, cfg, 85, 20);
    expect(engine.currentRepCount).toBe(1);

    engine.reset();
    expect(engine.currentRepCount).toBe(0);
    expect(engine.currentState).toBe(RepState.IDLE);
    expect(engine.smoothedAngleDeg).toBeNull();
  });

  it('resetForNewSet() mempertahankan total rep sesi', () => {
    const engine = new RepCounterEngine(PUSH_UP_CONFIG);
    const cfg = PUSH_UP_CONFIG;
    feedWith(engine, cfg, 170, 20);
    feedWith(engine, cfg, 85, 20);
    expect(engine.currentRepCount).toBe(1);

    engine.resetForNewSet();
    expect(engine.currentRepCount).toBe(1);
    expect(engine.currentState).toBe(RepState.IDLE);
  });
});

describe('RepCounterEngine - PUSH_UP posisi DEPAN', () => {
  it('satu siklus penuh menghasilkan tepat 1 rep', () => {
    const engine = new RepCounterEngine(PUSH_UP_FRONT_CONFIG);
    feedWith(engine, PUSH_UP_FRONT_CONFIG, 170, 20);
    expect(engine.currentState).toBe(RepState.UP);
    feedWith(engine, PUSH_UP_FRONT_CONFIG, 85, 20);
    expect(engine.currentRepCount).toBe(1);
    expect(engine.currentState).toBe(RepState.DOWN);
  });

  it('tiga siklus penuh menghasilkan 3 rep', () => {
    const engine = new RepCounterEngine(PUSH_UP_FRONT_CONFIG);
    for (let i = 0; i < 3; i += 1) {
      feedWith(engine, PUSH_UP_FRONT_CONFIG, 170, 20);
      feedWith(engine, PUSH_UP_FRONT_CONFIG, 85, 20);
    }
    expect(engine.currentRepCount).toBe(3);
  });

  it('crunch parsial di zona netral tidak dihitung', () => {
    const engine = new RepCounterEngine(PUSH_UP_FRONT_CONFIG);
    feedWith(engine, PUSH_UP_FRONT_CONFIG, 170, 20);
    feedWith(engine, PUSH_UP_FRONT_CONFIG, 145, 20);
    expect(engine.currentRepCount).toBe(0);
  });
});

describe('Konfigurasi pose (blueprint seksi 6.5)', () => {
  it('resolver memilih varian FRONT untuk Push-Up', () => {
    const front = resolveExerciseConfig('PUSH_UP', 'FRONT');
    expect(front.view).toBe('FRONT');
    expect(front.upThresholdDeg).toBe(155);
    expect(front.downThresholdDeg).toBe(130);
  });

  it('resolver fallback ke SIDE untuk olahraga tanpa varian FRONT', () => {
    expect(resolveExerciseConfig('SIT_UP', 'FRONT').view).toBe('SIDE');
    expect(resolveExerciseConfig('PUSH_UP').view).toBe('SIDE');
  });

  it('Push-Up: threshold dan arah sesuai tabel', () => {
    const cfg = resolveExerciseConfig('PUSH_UP');
    expect(cfg.upThresholdDeg).toBe(160);
    expect(cfg.downThresholdDeg).toBe(90);
    expect(cfg.hysteresisDeg).toBe(10);
    expect(cfg.upIsSmallAngle).toBe(false);
    const def = getExercise('PUSH_UP');
    expect(def?.defaultTargetSets).toBe(3);
    expect(def?.defaultTargetValue).toBe(10);
  });

  it('Sit-Up lutut ditekuk: threshold dan arah sesuai tabel', () => {
    const cfg = resolveExerciseConfig('SIT_UP');
    expect(cfg.upThresholdDeg).toBe(70);
    expect(cfg.downThresholdDeg).toBe(105);
    expect(cfg.hysteresisDeg).toBe(12);
    expect(cfg.upIsSmallAngle).toBe(true);
    const def = getExercise('SIT_UP');
    expect(def?.defaultTargetSets).toBe(3);
    expect(def?.defaultTargetValue).toBe(15);
  });

  it('landmark sudut utama sesuai tabel', () => {
    expect(PUSH_UP_CONFIG.leftAngle).toEqual({ a: 11, b: 13, c: 15 });
    expect(PUSH_UP_CONFIG.rightAngle).toEqual({ a: 12, b: 14, c: 16 });
    expect(SIT_UP_CONFIG.leftAngle).toEqual({ a: 11, b: 23, c: 25 });
    expect(SIT_UP_CONFIG.rightAngle).toEqual({ a: 12, b: 24, c: 26 });
    expect(SQUAT_CONFIG.leftAngle).toEqual({ a: 23, b: 25, c: 27 });
    expect(SQUAT_CONFIG.rightAngle).toEqual({ a: 24, b: 26, c: 28 });
  });

  it('Squat: threshold lutut dan target default 3 x 12', () => {
    expect(SQUAT_CONFIG.upThresholdDeg).toBe(160);
    expect(SQUAT_CONFIG.downThresholdDeg).toBe(95);
    expect(SQUAT_CONFIG.hysteresisDeg).toBe(10);
    expect(SQUAT_CONFIG.upIsSmallAngle).toBe(false);
    const def = getExercise('SQUAT');
    expect(def?.defaultTargetSets).toBe(3);
    expect(def?.defaultTargetValue).toBe(12);
    expect(def?.countType).toBe('rep');
  });
});
