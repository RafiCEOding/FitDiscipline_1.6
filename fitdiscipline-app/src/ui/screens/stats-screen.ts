import { WorkoutRepository } from '../../data/repository';
import { computeAchievements, computeUserStats, computeWeeklyProgress, weeklyBreakdown } from '../../data/stats';
import { allExercises, getExercise } from '../../domain/model/exercise-registry';
import { loadPreferences } from '../../core/preferences';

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
    const weekly = computeWeeklyProgress(sessions, loadPreferences().weeklyTarget);
    const badges = computeAchievements(sessions);

    const completed = sessions.filter((s) => s.isCompleted);
    const weeklyCard = `
      <section class="card">
        <h2 class="card__title">🎯 Target Mingguan</h2>
        <p class="card__subtitle">${weekly.count}/${weekly.target} sesi · 7 hari terakhir · ${weekly.completed ? 'tercapai' : `kurang ${weekly.remaining}`}</p>
        <div class="week-track weekly-target-track"><div class="week-fill" style="height:100%;min-width:0;width:${Math.round(weekly.progress * 100)}%;" title="${weekly.count} dari ${weekly.target} sesi"></div></div>
      </section>`;
    const badgeCard = `
      <section class="card">
        <h2 class="card__title">Lencana Pencapaian</h2>
        <div class="badge-grid">
          ${badges.map((b) => `
            <div class="badge${b.unlocked ? ' badge--unlocked' : ''}" title="${escapeHtml(b.description)}">
              <strong>${b.unlocked ? '✓ ' : ''}${escapeHtml(b.label)}</strong>
              <span>${b.id === 'REP_RECORD' ? `${b.value} rep` : `${b.value} hari`}</span>
            </div>`).join('')}
        </div>
      </section>`;
    if (completed.length === 0) {
      this.root.innerHTML = `
        ${weeklyCard}
        ${badgeCard}
        <section class="card empty-state">
          <h2 class="card__title">Statistik masih kosong</h2>
          <p class="card__subtitle">Selesaikan satu latihan untuk melihat streak, grafik 7 hari, dan total latihanmu.</p>
          <button type="button" class="btn btn--primary" data-action="start" data-exercise="PUSH_UP">Mulai latihan</button>
        </section>`;
      return;
    }
    const demoCount = completed.filter((s) => s.isDemo).length;
    const totalReps = completed
      .filter((s) => getExercise(s.exerciseId)?.countType !== 'duration')
      .reduce((a, s) => a + s.completedReps, 0);
    const totalHoldSeconds = completed
      .filter((s) => getExercise(s.exerciseId)?.countType === 'duration')
      .reduce((a, s) => a + s.completedReps, 0);

    const perExercise = allExercises().map((def) => {
      const done = sessions.filter((s) => s.isCompleted && s.exerciseId === def.id);
      return {
        def,
        count: done.length,
        total: done.reduce((a, s) => a + s.completedReps, 0),
      };
    });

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
      ${weeklyCard}
      ${badgeCard}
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
        <p class="card__subtitle">${stats.totalWorkouts} sesi${demoCount > 0 ? ` (${demoCount} contoh)` : ''} · ${totalReps} rep${totalHoldSeconds > 0 ? ` · ${totalHoldSeconds} detik tahan` : ''} ·
          ${Math.floor(stats.totalDurationSeconds / 60)} mnt ${stats.totalDurationSeconds % 60} dtk</p>
      </section>
      <section class="card">
        <h2 class="card__title">Per Olahraga</h2>
        ${perExercise
          .map(
            ({ def, count, total }) =>
              `<p class="card__subtitle">${def.icon} ${escapeHtml(def.name)}: ${count} sesi · ${total} ${def.countType === 'duration' ? 'detik' : 'rep'}</p>`,
          )
          .join('')}
      </section>`;
  }

  destroy(): void {
    this.destroyed = true;
    this.root.remove();
  }
}
