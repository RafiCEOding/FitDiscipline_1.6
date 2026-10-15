import { WorkoutRepository } from '../../data/repository';
import { computeUserStats, weeklyBreakdown } from '../../data/stats';

/**
 * StatsScreen — streak, grafik mingguan, breakdown (BLUEPRINT-PWA.md §7.6).
 * Dihitung on-demand dari IndexedDB; tidak ada penyimpanan terpisah.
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

export class StatsScreen {
  private root: HTMLElement;
  private destroyed = false;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'stats';
    container.appendChild(this.root);
  }

  async start(): Promise<void> {
    if (this.destroyed) return;
    const sessions = await new WorkoutRepository().getAll();
    const stats = computeUserStats(sessions);
    const week = weeklyBreakdown(sessions);
    const max = Math.max(1, ...week.map((w) => w.count));

    const pushReps = sessions
      .filter((s) => s.isCompleted && s.exerciseId === 'PUSH_UP')
      .reduce((a, s) => a + s.completedReps, 0);
    const sitReps = sessions
      .filter((s) => s.isCompleted && s.exerciseId === 'SIT_UP')
      .reduce((a, s) => a + s.completedReps, 0);
    const pushCount = sessions.filter((s) => s.isCompleted && s.exerciseId === 'PUSH_UP').length;
    const sitCount = sessions.filter((s) => s.isCompleted && s.exerciseId === 'SIT_UP').length;

    const bars = week
      .map(
        (w) => `
        <div class="week-col">
          <div class="week-track">
            <div class="week-fill" style="height:${Math.round((w.count / max) * 100)}%;min-height:${w.count > 0 ? '8px' : '0'};" title="${w.count} sesi"></div>
          </div>
          <span class="week-label">${escapeHtml(w.label)}</span>
          <span class="week-count">${w.count}</span>
        </div>`,
      )
      .join('');

    this.root.innerHTML = `
      <section class="card hero">
        <h2 class="card__title">🔥 Streak Kedisiplinan</h2>
        <p class="card__subtitle"><span class="hero__number">${stats.currentStreak} hari</span></p>
        <p class="card__subtitle">Terpanjang: ${stats.longestStreak} hari · Minggu ini: ${stats.thisWeekCount} sesi</p>
      </section>
      <section class="card">
        <h2 class="card__title">Aktivitas 7 Hari Terakhir</h2>
        <div class="week-chart">${bars}</div>
      </section>
      <section class="card">
        <h2 class="card__title">Total</h2>
        <p class="card__subtitle">${stats.totalWorkouts} sesi · ${stats.totalReps} rep ·
          ${Math.floor(stats.totalDurationSeconds / 60)} mnt ${stats.totalDurationSeconds % 60} dtk</p>
      </section>
      <section class="card">
        <h2 class="card__title">Per Olahraga</h2>
        <p class="card__subtitle">Push-Up: ${pushCount} sesi · ${pushReps} rep</p>
        <p class="card__subtitle">Sit-Up: ${sitCount} sesi · ${sitReps} rep</p>
      </section>`;
  }

  destroy(): void {
    this.destroyed = true;
    this.root.remove();
  }
}
