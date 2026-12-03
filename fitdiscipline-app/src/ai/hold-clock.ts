/**
 * HoldClock — penghitung detik murni untuk olahraga durasi (Plank).
 *
 * Dipisah dari UI agar aturan "timer hanya maju saat form valid" bisa
 * diuji tanpa DOM/kamera.
 */
export class HoldClock {
  private seconds = 0;

  constructor(private readonly targetSeconds: number) {}

  get currentSeconds(): number {
    return this.seconds;
  }

  get target(): number {
    return this.targetSeconds;
  }

  get isComplete(): boolean {
    return this.targetSeconds > 0 && this.seconds >= this.targetSeconds;
  }

  /** Tambah 1 detik hanya bila form valid. Return true saat target tercapai. */
  tick(formValid: boolean): boolean {
    if (!formValid) return false;
    this.seconds += 1;
    return this.isComplete;
  }

  reset(): void {
    this.seconds = 0;
  }
}
