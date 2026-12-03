import type { NormalizedLandmark, PoseConfig } from '../domain/model/pose-config';
import { angleFromDefinition, selectSide } from './angle-utils';

/**
 * Status state machine (BLUEPRINT-PWA.md §6.6).
 * IDLE → MOVING_UP → UP → MOVING_DOWN → DOWN → (kembali ke UP untuk rep berikutnya)
 */
export enum RepState {
  IDLE = 'IDLE',
  MOVING_UP = 'MOVING_UP',
  UP = 'UP',
  MOVING_DOWN = 'MOVING_DOWN',
  DOWN = 'DOWN',
}

export interface RepResult {
  readonly repCount: number;
  readonly lastAngleDeg: number | null;
  readonly state: RepState;
  /** true HANYA pada frame saat satu rep selesai dihitung (untuk memicu bunyi). */
  readonly repJustCompleted: boolean;
  /** Khusus olahraga durasi (mis. Plank): true bila form dalam toleransi. */
  readonly formValid?: boolean;
}

export interface RepCounterOptions {
  /** Koefisien smoothing EMA. Default 0.3 (§9). */
  readonly emaAlpha?: number;
  /** Debug: expose sudut mentah sebelum smoothing. */
  readonly debug?: boolean;
}

const DEFAULT_EMA_ALPHA = 0.3;

/**
 * RepCounterEngine — VERSI DIRECTION-AWARE (perbaikan atas pseudocode native §6.6).
 *
 * Perbaikan kunci: mesin ini TIDAK pernah membandingkan `angle > UP_THRESHOLD`
 * secara absolut. Semua keputusan melewati `isInUpZone()` / `isInDownZone()` yang
 * membaca flag `config.upIsSmallAngle`. Tanpa itu, Sit-Up (UP=95 / DOWN=150)
 * tidak pernah dapat mencapai kondisi apa pun.
 *
 * Pure function dari landmark: tidak menyentuh DOM, tidak butuh worker.
 * Berjalan di dalam Web Worker (pose-worker.ts) pada app nyata.
 */
export class RepCounterEngine {
  private state: RepState = RepState.IDLE;
  private repCount = 0;
  private stableFrames = 0;
  /** True setelah posisi ATAS terkonfirmasi stabil; dipakai saat transisi ke BAWAH. */
  private upConfirmed = false;
  private emaAngleDeg: number | null = null;
  private lastFrameValid = false;
  private lastRawAngleDeg: number | null = null;
  /** Sisi yang dipakai pada frame terakhir ('LEFT' | 'RIGHT' | null bila invalid). */
  private lastSide: 'LEFT' | 'RIGHT' | null = null;
  private readonly emaAlpha: number;
  /** true -> lastAngleDeg melaporkan sudut mentah (untuk debug/kalibrasi). */
  private readonly debug: boolean;

  constructor(
    private readonly config: PoseConfig,
    options: RepCounterOptions = {},
  ) {
    this.emaAlpha = options.emaAlpha ?? DEFAULT_EMA_ALPHA;
    this.debug = options.debug ?? false;
  }

  get currentState(): RepState {
    return this.state;
  }

  get currentRepCount(): number {
    return this.repCount;
  }

  get smoothedAngleDeg(): number | null {
    return this.emaAngleDeg;
  }

  /** Sisi tubuh yang dipakai AUTO-side pada frame terakhir (untuk overlay). */
  get trackedSide(): 'LEFT' | 'RIGHT' | null {
    return this.lastSide;
  }

  /**
   * Snapshot debug untuk kalibrasi threshold di device nyata (§9):
   * sudut mentah vs sudah smoothing + sisi terlacak.
   */
  debugSnapshot(): { rawDeg: number | null; smoothedDeg: number | null; side: 'LEFT' | 'RIGHT' | null } {
    if (!this.debug) return { rawDeg: null, smoothedDeg: null, side: null };
    return { rawDeg: this.lastRawAngleDeg, smoothedDeg: this.emaAngleDeg, side: this.lastSide };
  }

  reset(): void {
    this.state = RepState.IDLE;
    this.repCount = 0;
    this.stableFrames = 0;
    this.upConfirmed = false;
    this.emaAngleDeg = null;
    this.lastFrameValid = false;
    this.lastSide = null;
    this.lastRawAngleDeg = null;
  }

  /** Set ulang antar-set tanpa menghapus total rep sesi. */
  resetForNewSet(): void {
    this.state = RepState.IDLE;
    this.stableFrames = 0;
    this.upConfirmed = false;
    this.emaAngleDeg = null;
    this.lastFrameValid = false;
    this.lastSide = null;
    this.lastRawAngleDeg = null;
  }

  processLandmarks(landmarks: readonly NormalizedLandmark[]): RepResult {
    const rawAngle = this.computeRawAngle(landmarks);
    this.lastRawAngleDeg = rawAngle;
    this.lastFrameValid = rawAngle !== null;

    // Frame tidak valid (landmark teroklusi / tak terlihat): jangan majukan state,
    // cukup destabilkan debounce.
    if (rawAngle === null) {
      this.stableFrames = 0;
      return this.result(false);
    }

    const angle = this.emaSmooth(rawAngle);
    const inUp = this.isInUpZone(angle);
    const inDown = this.isInDownZone(angle);

    // --- Zona ATAS: naik dan stabil di atas -> konfirmasi sudah sampai ATAS ---
    if (inUp && !inDown) {
      this.stableFrames++;
      if (this.stableFrames >= this.config.minFramesPerState) {
        this.state = RepState.UP;
        this.upConfirmed = true;
        this.stableFrames = 0;
      } else {
        // Sudah pernah terkonfirmasi di atas? Jangan turunkan ke MOVING_UP,
        // cukup pertahankan state UP yang stabil.
        this.state = this.upConfirmed ? RepState.UP : RepState.MOVING_UP;
      }
      return this.result(false);
    }

    // --- Zona BAWAH: turun dan stabil di bawah -> satu rep selesai ---
    if (inDown) {
      // Sudah stabil di bawah dan tidak ada posisi atas yang menunggu diselesaikan:
      // jangan reset debounce, atau state akan berosilasi DOWN<->MOVING_DOWN.
      if (this.state === RepState.DOWN && !this.upConfirmed) {
        return this.result(false);
      }

      this.stableFrames++;
      if (this.stableFrames >= this.config.minFramesPerState) {
        // `upConfirmed` (bukan state === UP) yang jadi penentu: selama debounce
        // state sudah MOVING_DOWN, sehingga pengecekan `state === UP` akan
        // selalu gagal dan rep tidak pernah terhitung.
        const repJustCompleted = this.upConfirmed;
        if (repJustCompleted) {
          this.repCount++;
          this.upConfirmed = false;
        }
        this.state = RepState.DOWN;
        this.stableFrames = 0;
        return this.result(repJustCompleted);
      }
      this.state = RepState.MOVING_DOWN;
      return this.result(false);
    }

    // --- Zona netral: kembali ke state stabil terdekat ---
    this.stableFrames = 0;
    if (this.state === RepState.MOVING_UP) {
      this.state = this.upConfirmed ? RepState.UP : RepState.IDLE;
    } else if (this.state === RepState.MOVING_DOWN) {
      this.state = RepState.DOWN;
    }

    return this.result(false);
  }

  /* --------------------------- internal --------------------------- */

  private computeRawAngle(landmarks: readonly NormalizedLandmark[]): number | null {
    const selection = selectSide(
      landmarks,
      this.config.landmarkSide,
      this.config.leftAngle,
      this.config.rightAngle,
    );
    if (!selection) {
      this.lastSide = null;
      return null;
    }
    this.lastSide = selection.side;
    return angleFromDefinition(landmarks, selection.definition);
  }

  private isInUpZone(angleDeg: number): boolean {
    const h = this.config.hysteresisDeg;
    return this.config.upIsSmallAngle
      ? angleDeg <= this.config.upThresholdDeg + h
      : angleDeg >= this.config.upThresholdDeg - h;
  }

  private isInDownZone(angleDeg: number): boolean {
    const h = this.config.hysteresisDeg;
    return this.config.upIsSmallAngle
      ? angleDeg >= this.config.downThresholdDeg - h
      : angleDeg <= this.config.downThresholdDeg + h;
  }

  private emaSmooth(angleDeg: number): number {
    if (this.emaAngleDeg === null) {
      this.emaAngleDeg = angleDeg;
    } else {
      const a = this.emaAlpha;
      this.emaAngleDeg = a * angleDeg + (1 - a) * this.emaAngleDeg;
    }
    return this.emaAngleDeg;
  }

  private result(repJustCompleted: boolean): RepResult {
    return {
      repCount: this.repCount,
      // Frame invalid harus melaporkan null, bukan sisa EMA lama:
      // kalau tidak, UI menampilkan sudut yang sudah basi saat tubuh teroklusi.
      lastAngleDeg: this.lastFrameValid ? this.emaAngleDeg : null,
      state: this.state,
      repJustCompleted,
    };
  }
}
