/**
 * WorkoutSummaryScreen — ringkasan pasca-latihan (BLUEPRINT-PWA.md §7.7).
 * Data dibaca dari sessionStorage 'fitdiscipline:last-summary' yang ditulis
 * WorkoutScreen.finish(). Tidak ada getar; perayaan murni visual.
 */

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export interface LastSummary {
  exerciseId: string;
  exerciseName: string;
  totalRep: number;
  sets: number;
  durationSeconds: number;
  finishedAt: number;
}

export function readLastSummary(): LastSummary | null {
  try {
    const raw = sessionStorage.getItem('fitdiscipline:last-summary');
    if (!raw) return null;
    const o = JSON.parse(raw) as LastSummary;
    if (typeof o.totalRep !== 'number' || typeof o.exerciseName !== 'string') return null;
    return o;
  } catch {
    return null;
  }
}

export interface SummaryScreenOptions {
  onHome: () => void;
  onHistory: () => void;
  onRetry: (exerciseId: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${`${m}`.padStart(2, '0')}:${`${s}`.padStart(2, '0')}`;
}

export class SummaryScreen {
  private root: HTMLElement;

  constructor(
    container: HTMLElement,
    private readonly options: SummaryScreenOptions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'summary';
    container.appendChild(this.root);
  }

  async start(): Promise<void> {
    const s = readLastSummary();
    if (!s) {
      this.root.innerHTML = `
        <section class="card">
          <h2 class="card__title">Belum ada ringkasan</h2>
          <p class="card__subtitle">Selesaikan satu sesi latihan untuk melihat ringkasan di sini.</p>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn--primary" id="sum-home">Ke Home</button>
          </div>
        </section>`;
      this.root.querySelector('#sum-home')?.addEventListener('click', () => this.options.onHome());
      return;
    }

    this.root.innerHTML = `
      <section class="card hero hero--celebrate">
        <p style="font-size:48px;margin:0;" aria-hidden="true">🏆</p>
        <h2 class="card__title" style="font-size:20px;">Latihan Selesai!</h2>
        <p class="card__subtitle">${escapeHtml(s.exerciseName)}</p>
      </section>
      <section class="card">
        <h2 class="card__title">Ringkasan</h2>
        <p class="card__subtitle">Total rep: <b>${s.totalRep}</b></p>
        <p class="card__subtitle">Set selesai: <b>${s.sets}</b></p>
        <p class="card__subtitle">Durasi: <b>${formatDuration(s.durationSeconds)}</b></p>
        <p class="card__subtitle">Sesi otomatis tersimpan offline &amp; siap disinkronkan ke Laragon dari Riwayat.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
          <button type="button" class="btn btn--primary" id="sum-again">Latihan Lagi</button>
          <button type="button" class="btn btn--accent" id="sum-history">Lihat Riwayat</button>
          <button type="button" class="btn btn--ghost" id="sum-home">Home</button>
        </div>
      </section>`;

    this.root.querySelector('#sum-home')?.addEventListener('click', () => this.options.onHome());
    this.root.querySelector('#sum-history')?.addEventListener('click', () => this.options.onHistory());
    this.root.querySelector('#sum-again')?.addEventListener('click', () => this.options.onRetry(s.exerciseId));
  }

  destroy(): void {
    this.root.remove();
  }
}
