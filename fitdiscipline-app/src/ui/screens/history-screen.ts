import { db, getOrCreateDeviceId } from '../../data/local/db';
import { SyncClient } from '../../data/remote/sync-client';
import { WorkoutRepository, SyncService } from '../../data/repository';
import {
  ALL_EXERCISE_IDS,
  exerciseCountUnit,
  exerciseName,
  getExercise,
  type ExerciseId,
} from '../../domain/model/exercise-registry';
import { isDemoSession } from '../../data/demo-data';

/**
 * HistoryScreen — daftar sesi + filter per olahraga (BLUEPRINT-PWA.md §7.5).
 * Offline-first (baca IndexedDB). Tombol "Sinkronkan" mendorong sesi
 * pending ke Laragon via backup-tanpa-login.
 */

type Filter = 'ALL' | ExerciseId;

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

function apiBaseUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('api');
  if (fromQuery) return fromQuery;
  return `${location.protocol}//${location.hostname}/fitdiscipline-api`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${`${m}`.padStart(2, '0')}:${`${s}`.padStart(2, '0')}`;
}

export class HistoryScreen {
  private root: HTMLElement;
  private filter: Filter = 'ALL';
  private destroyed = false;
  private syncMsg = '';

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'history';
    container.appendChild(this.root);
  }

  async start(): Promise<void> {
    await this.render();
  }

  destroy(): void {
    this.destroyed = true;
    this.root.remove();
  }

  private async render(): Promise<void> {
    if (this.destroyed) return;
    const repo = new WorkoutRepository();
    const [sessions, exercises, pending, deviceId] = await Promise.all([
      repo.getAll(),
      db.exercises.toArray(),
      repo.getPendingSync(),
      getOrCreateDeviceId().catch(() => '-'),
    ]);
    const nameOf = (id: string): string =>
      exercises.find((e) => e.id === id)?.name ?? exerciseName(id);
    const shown = this.filter === 'ALL' ? sessions : sessions.filter((s) => s.exerciseId === this.filter);
    const demoCount = sessions.filter(isDemoSession).length;

    const filterBtn = (f: Filter, label: string): string =>
      `<button type="button" class="tab${this.filter === f ? ' tab--active' : ''}"
        data-filter="${f}">${label}</button>`;
    const exerciseFilters = ALL_EXERCISE_IDS.map((id) => {
      const def = getExercise(id);
      return filterBtn(id, `${def?.icon ?? ''} ${def?.name ?? id}`.trim());
    }).join('');

    const filterLabel = this.filter === 'ALL' ? '' : ` untuk ${exerciseName(this.filter)}`;
    const startExercise = this.filter === 'ALL' ? 'PUSH_UP' : this.filter;
    const cards =
      shown.length === 0
        ? `<section class="card empty-state">
            <h2 class="card__title">Belum ada sesi${filterLabel}</h2>
            <p class="card__subtitle">Selesaikan satu latihan untuk mulai mengisi riwayat dan grafik.</p>
            <button type="button" class="btn btn--primary" data-action="start" data-exercise="${startExercise}">Mulai latihan</button>
          </section>`
        : shown
            .map((s) => {
              const icon = getExercise(s.exerciseId)?.icon;
              const unit = exerciseCountUnit(s.exerciseId);
              return `
          <section class="card" style="display:flex;gap:12px;align-items:center;">
            <div style="flex:1;">
              <h2 class="card__title">${icon ? `${icon} ` : ''}${escapeHtml(nameOf(s.exerciseId))} · ${s.completedReps} ${unit}</h2>
              <p class="card__subtitle">${escapeHtml(s.date)} · ${s.completedSets} set · ${formatDuration(s.durationSeconds)}${s.isDemo ? ' · <span class="pill">contoh</span>' : ''}${s.pendingSync ? ' · <span class="pill">belum tersinkron</span>' : ' · <span class="pill pill--ok">tersimpan</span>'}</p>
            </div>
            <button type="button" class="btn btn--ghost" data-del="${escapeHtml(s.id)}"
              style="min-height:36px;color:#dc2626;border-color:#dc2626;">Hapus</button>
          </section>`;
            })
            .join('');

    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Riwayat Latihan</h2>
        <p class="card__subtitle">${sessions.length} sesi total${demoCount > 0 ? ` · ${demoCount} data contoh` : ''} · ${pending.length} menunggu sinkron</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;">
          ${filterBtn('ALL', 'Semua')}
          ${exerciseFilters}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center;">
          <button type="button" class="btn btn--accent" id="hist-sync">Sinkronkan ke Laragon</button>
          ${this.syncMsg ? `<span class="card__subtitle">${escapeHtml(this.syncMsg)}</span>` : ''}
        </div>
        <p class="card__subtitle" style="margin-top:8px;">Perangkat: ${escapeHtml(deviceId.slice(0, 8))}… (backup-tanpa-login)</p>
      </section>
      ${cards}`;

    this.root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filter = (btn.dataset.filter ?? 'ALL') as Filter;
        void this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => void this.remove(btn.dataset.del ?? ''));
    });
    this.root.querySelector('#hist-sync')?.addEventListener('click', () => void this.sync());
  }

  private async remove(id: string): Promise<void> {
    await new WorkoutRepository().deleteSession(id);
    await this.render();
  }

  private async sync(): Promise<void> {
    this.syncMsg = 'Menyinkronkan...';
    await this.render();
    try {
      const svc = new SyncService(new SyncClient(apiBaseUrl()));
      const out = await svc.run();
      this.syncMsg = `OK: ${out.pushed} terkirim, ${out.pulled} ditarik.`;
    } catch (err) {
      this.syncMsg = `Gagal: ${err instanceof Error ? err.message : String(err)}`;
    }
    await this.render();
  }
}
