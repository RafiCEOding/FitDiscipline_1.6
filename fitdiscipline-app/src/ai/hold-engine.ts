import type { NormalizedLandmark, PoseConfig } from '../domain/model/pose-config';
import { angleFromDefinition, selectSide } from './angle-utils';
import { RepState, type RepResult } from './rep-counter-engine';

const DEFAULT_EMA_ALPHA = 0.3;

/**
 * HoldEngine — mesin untuk olahraga berbasis DURASI (mis. Plank).
 *
 * Tidak menghitung rep. Tugasnya hanya menjawab: apakah garis form
 * (mis. bahu–pinggul–pergelangan kaki) sedang lurus dalam toleransi?
 * Timer di UI hanya maju saat `formValid === true`.
 *
 * Hysteresis mencegah timer berhenti karena noise satu-dua frame:
 * masuk zona valid saat sudut >= ideal - toleransi, keluar saat
 * sudut < ideal - toleransi - hysteresis.
 */
export class HoldEngine {
  private emaAngleDeg: number | null = null;
  private valid = false;
  private lastAngleDeg: number | null = null;
  private lastSide: 'LEFT' | 'RIGHT' | null = null;
  private readonly emaAlpha: number;

  constructor(
    private readonly config: PoseConfig,
    options: { emaAlpha?: number } = {},
  ) {
    this.emaAlpha = options.emaAlpha ?? DEFAULT_EMA_ALPHA;
  }

  get trackedSide(): 'LEFT' | 'RIGHT' | null {
    return this.lastSide;
  }

  reset(): void {
    this.resetState();
  }

  resetForNewSet(): void {
    this.resetState();
  }

  processLandmarks(landmarks: readonly NormalizedLandmark[]): RepResult {
    const raw = this.computeRawAngle(landmarks);
    if (raw === null) {
      // Landmark tak terlihat: form tidak bisa diverifikasi -> timer berhenti.
      this.emaAngleDeg = null;
      this.lastAngleDeg = null;
      this.lastSide = null;
      this.valid = false;
      return this.result();
    }

    const angle = this.emaSmooth(raw);
    this.lastAngleDeg = angle;

    const ideal = this.config.formCheck?.idealDeg ?? 180;
    const tolerance = this.config.formCheck?.toleranceDeg ?? 20;
    const enterValid = ideal - tolerance;
    const exitValid = enterValid - Math.max(0, this.config.hysteresisDeg);

    if (angle >= enterValid) {
      this.valid = true;
    } else if (angle < exitValid) {
      this.valid = false;
    }

    return this.result();
  }

  private resetState(): void {
    this.emaAngleDeg = null;
    this.valid = false;
    this.lastAngleDeg = null;
    this.lastSide = null;
  }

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

  private emaSmooth(angleDeg: number): number {
    if (this.emaAngleDeg === null) {
      this.emaAngleDeg = angleDeg;
    } else {
      const a = this.emaAlpha;
      this.emaAngleDeg = a * angleDeg + (1 - a) * this.emaAngleDeg;
    }
    return this.emaAngleDeg;
  }

  private result(): RepResult {
    return {
      repCount: 0,
      lastAngleDeg: this.lastAngleDeg,
      state: this.valid ? RepState.UP : RepState.DOWN,
      repJustCompleted: false,
      formValid: this.valid,
    };
  }
}
