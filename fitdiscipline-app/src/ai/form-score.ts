export interface FormScoreSnapshot {
  totalFrames: number;
  validFrames: number;
  score: number;
}

export class FormScoreTracker {
  private totalFrames = 0;
  private validFrames = 0;

  record(formValid: boolean): void {
    this.totalFrames += 1;
    if (formValid) this.validFrames += 1;
  }

  reset(): void {
    this.totalFrames = 0;
    this.validFrames = 0;
  }

  get score(): number {
    if (this.totalFrames === 0) return 0;
    return Math.round((this.validFrames / this.totalFrames) * 100);
  }

  snapshot(): FormScoreSnapshot {
    return {
      totalFrames: this.totalFrames,
      validFrames: this.validFrames,
      score: this.score,
    };
  }
}
