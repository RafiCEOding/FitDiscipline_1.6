import {
  getAudioState,
  getVolume,
  isMuted,
  playRepSound,
  resumeAudio,
  setMuted,
  setVolume,
} from '../../core/audio-feedback';
import {
  clampWeeklyTarget,
  loadPreferences,
  saveAudioPreferences,
  saveThemePreference,
  saveWeeklyTarget,
  WEEKLY_TARGET_MAX,
  WEEKLY_TARGET_MIN,
  type ThemePreference,
} from '../../core/preferences';
import { applyTheme } from '../../core/theme';
import {
  createBackupFromDb,
  deleteWorkoutHistory,
  importBackupText,
} from '../../data/backup-repository';
import { countDemoSessions, deleteDemoData, seedDemoData } from '../../data/demo';
import { db, toIsoDate } from '../../data/local/db';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

type StatusKind = 'info' | 'ok' | 'error';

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

export class SettingsScreen {
  private root: HTMLElement;
  private theme: ThemePreference = 'system';
  private muted = false;
  private volume = 1;
  private weeklyTarget = 5;
  private sessions = 0;
  private schedules = 0;
  private demoSessions = 0;
  private status = '';
  private statusKind: StatusKind = 'info';
  private destroyed = false;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'settings';
    container.appendChild(this.root);
  }

  async start(): Promise<void> {
    if (this.destroyed) return;
    const prefs = loadPreferences();
    this.theme = prefs.theme;
    this.muted = prefs.audioMuted;
    this.volume = prefs.audioVolume;
    this.weeklyTarget = prefs.weeklyTarget;
    setMuted(this.muted);
    setVolume(this.volume);
    applyTheme(this.theme);
    await this.reloadCounts();
    this.render();
  }

  destroy(): void {
    this.destroyed = true;
    this.root.remove();
  }

  private async reloadCounts(): Promise<void> {
    const [sessions, schedules, demoSessions] = await Promise.all([
      db.workoutSessions.count(),
      db.schedules.count(),
      countDemoSessions(),
    ]);
    this.sessions = sessions;
    this.schedules = schedules;
    this.demoSessions = demoSessions;
  }

  private setStatus(message: string, kind: StatusKind = 'info'): void {
    this.status = message;
    this.statusKind = kind;
    const el = this.root.querySelector<HTMLElement>('#set-status');
    if (!el) return;
    el.textContent = message;
    el.className = `settings-status settings-status--${kind}`;
  }

  private audioSummary(): string {
    if (this.muted) return 'Mute aktif — semua bunyi dimatikan.';
    if (this.volume <= 0) return 'Volume 0% — bunyi tidak terdengar.';
    const state = getAudioState();
    if (state === 'running') return 'Audio siap.';
    if (state === 'suspended') return 'Audio belum aktif; tekan Tes Bunyi.';
    return 'Browser ini tidak mendukung Web Audio.';
  }

  private updateSoundStatus(message: string): void {
    const el = this.root.querySelector<HTMLElement>('#set-sound-status');
    if (el) el.textContent = message;
  }

  private updateThemeButtons(): void {
    this.root.querySelectorAll<HTMLElement>('[data-theme-pref]').forEach((btn) => {
      const active = btn.dataset.themePref === this.theme;
      btn.classList.toggle('tab--active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  private render(): void {
    const volumePercent = Math.round(this.volume * 100);
    const statusClass = `settings-status settings-status--${this.statusKind}`;

    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">🔊 Suara Latihan</h2>
        <p class="card__subtitle">Bunyi rep, set, dan peringatan form memakai pengaturan ini.</p>
        <label class="settings-row" for="set-muted">
          <span>
            <b>Mute semua bunyi</b><br />
            <span class="card__subtitle">Latihan tetap berjalan tanpa suara.</span>
          </span>
          <input id="set-muted" type="checkbox" ${this.muted ? 'checked' : ''} />
        </label>
        <div class="settings-field">
          <label for="set-volume"><b>Volume</b> <output id="set-volume-value">${volumePercent}%</output></label>
          <input id="set-volume" type="range" min="0" max="100" step="5" value="${volumePercent}" />
        </div>
        <div class="settings-actions">
          <button type="button" class="btn btn--primary" id="set-test">Tes Bunyi</button>
          <span class="settings-hint" id="set-sound-status">${escapeHtml(this.audioSummary())}</span>
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">🌗 Tampilan</h2>
        <p class="card__subtitle">Mode Sistem mengikuti pengaturan terang/gelap perangkat.</p>
        <div class="settings-tabs" role="radiogroup" aria-label="Tema tampilan">
          ${this.themeButton('system', 'Sistem')}
          ${this.themeButton('light', 'Terang')}
          ${this.themeButton('dark', 'Gelap')}
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">🎯 Target Mingguan</h2>
        <p class="card__subtitle">Target sesi selesai dalam 7 hari terakhir. Lencana streak tidak direset saat target mingguan belum tercapai.</p>
        <div class="settings-field">
          <label for="set-weekly-target"><b>Target mingguan</b> sesi/minggu</label>
          <div class="settings-actions">
            <input id="set-weekly-target" type="number" min="${WEEKLY_TARGET_MIN}" max="${WEEKLY_TARGET_MAX}" step="1" value="${this.weeklyTarget}" />
            <button type="button" class="btn btn--primary" id="set-weekly-target-save">Simpan target mingguan</button>
          </div>
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">💾 Data</h2>
        <p class="card__subtitle">${this.sessions} sesi latihan (${this.demoSessions} contoh) · ${this.schedules} jadwal tersimpan di perangkat ini.</p>
        <p class="card__subtitle">Backup berisi riwayat, jadwal, dan target. Identitas perangkat dan pengaturan tidak diekspor.</p>
        <div class="settings-actions">
          <button type="button" class="btn btn--primary" id="set-export">Ekspor Data</button>
          <button type="button" class="btn btn--ghost" id="set-import">Impor Data</button>
          <input id="set-file" type="file" accept="application/json,.json" hidden />
        </div>
        <div class="settings-actions">
          <button type="button" class="btn btn--ghost" id="set-demo-fill" ${this.demoSessions > 0 ? 'disabled' : ''}>Isi data contoh</button>
          <button type="button" class="btn btn--ghost" id="set-demo-clear" ${this.demoSessions === 0 ? 'disabled' : ''}>Hapus data contoh</button>
        </div>
        <p class="card__subtitle">Data contoh ditandai <span class="pill">contoh</span> di Riwayat. Menghapusnya tidak menyentuh sesi asli.</p>
        <div class="settings-danger">
          <button type="button" class="btn btn--danger" id="set-delete">Hapus Riwayat Latihan</button>
          <p class="card__subtitle">Hanya menghapus riwayat di perangkat ini. Data di server tetap ada dan dapat muncul lagi bila disinkronkan.</p>
        </div>
        <p class="${statusClass}" id="set-status" role="status">${escapeHtml(this.status)}</p>
      </section>`;

    this.wire();
  }

  private themeButton(value: ThemePreference, label: string): string {
    const active = value === this.theme;
    return `<button type="button" class="tab${active ? ' tab--active' : ''}" data-theme-pref="${value}"
      role="radio" aria-checked="${active}">${label}</button>`;
  }

  private wire(): void {
    this.root.querySelector<HTMLInputElement>('#set-muted')?.addEventListener('change', (event) => {
      this.muted = (event.target as HTMLInputElement).checked;
      setMuted(this.muted);
      saveAudioPreferences(this.muted, this.volume);
      this.updateSoundStatus(this.audioSummary());
    });

    this.root.querySelector<HTMLInputElement>('#set-volume')?.addEventListener('input', (event) => {
      this.volume = Number((event.target as HTMLInputElement).value) / 100;
      setVolume(this.volume);
      saveAudioPreferences(this.muted, this.volume);
      const out = this.root.querySelector<HTMLOutputElement>('#set-volume-value');
      if (out) out.textContent = `${Math.round(this.volume * 100)}%`;
      this.updateSoundStatus(this.audioSummary());
    });

    this.root.querySelector('#set-test')?.addEventListener('click', () => void this.testSound());

    this.root.querySelector('#set-weekly-target-save')?.addEventListener('click', () => {
      const input = this.root.querySelector<HTMLInputElement>('#set-weekly-target');
      const value = Number(input?.value ?? this.weeklyTarget);
      this.weeklyTarget = clampWeeklyTarget(value);
      saveWeeklyTarget(this.weeklyTarget);
      if (input) input.value = String(this.weeklyTarget);
      this.setStatus(`Target mingguan disimpan: ${this.weeklyTarget} sesi/minggu.`, 'ok');
    });

    this.root.querySelectorAll<HTMLElement>('[data-theme-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const value = btn.dataset.themePref;
        if (value !== 'system' && value !== 'light' && value !== 'dark') return;
        this.theme = value;
        applyTheme(value);
        saveThemePreference(value);
        this.updateThemeButtons();
        this.setStatus('Tema tampilan disimpan.', 'ok');
      });
    });

    this.root.querySelector('#set-export')?.addEventListener('click', () => void this.exportData());
    this.root.querySelector('#set-demo-fill')?.addEventListener('click', () => void this.fillDemo());
    this.root.querySelector('#set-demo-clear')?.addEventListener('click', () => void this.clearDemo());

    const fileInput = this.root.querySelector<HTMLInputElement>('#set-file');
    this.root.querySelector('#set-import')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', () => void this.importFile(fileInput));

    this.root.querySelector('#set-delete')?.addEventListener('click', () => void this.deleteHistory());
  }

  private async testSound(): Promise<void> {
    const ok = await resumeAudio();
    if (ok && !isMuted() && getVolume() > 0) playRepSound();
    if (isMuted()) {
      this.updateSoundStatus('Mute aktif — matikan mute dulu untuk mendengar tes.');
      return;
    }
    if (getVolume() <= 0) {
      this.updateSoundStatus('Volume 0% — naikkan volume dulu untuk mendengar tes.');
      return;
    }
    this.updateSoundStatus(
      ok
        ? 'Beep dimainkan — kalau tidak terdengar, cek volume media / izin Suara situs.'
        : 'Audio terkunci browser — coba ketuk lagi, lalu cek izin Suara situs.',
    );
  }

  private async exportData(): Promise<void> {
    try {
      const result = await createBackupFromDb();
      const blob = new Blob([JSON.stringify(result.payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `fitdiscipline-backup-${toIsoDate()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.setStatus(
        `Backup diekspor: ${result.sessionCount} sesi, ${result.scheduleCount} jadwal, ${result.targetCount} target.`,
        'ok',
      );
    } catch (err) {
      this.setStatus(`Gagal mengekspor: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  private async importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      this.setStatus('File terlalu besar (maksimal 5 MB).', 'error');
      return;
    }

    try {
      const result = await importBackupText(await file.text());
      await this.reloadCounts();
      this.setStatus(
        `Impor selesai: ${result.sessionsAdded} sesi baru, ${result.sessionsSkipped} duplikat dilewati, ` +
          `${result.schedulesAdded} jadwal baru, ${result.schedulesUpdated} jadwal diperbarui, ` +
          `${result.targetsApplied} target diterapkan.`,
        'ok',
      );
      this.render();
    } catch (err) {
      this.setStatus(`Gagal mengimpor: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  private async fillDemo(): Promise<void> {
    try {
      const count = await seedDemoData();
      await this.reloadCounts();
      this.setStatus(
        `${count} sesi contoh ditambahkan. Lihat Riwayat dan Statistik untuk demo grafik serta streak.`,
        'ok',
      );
      this.render();
    } catch (err) {
      this.setStatus(`Gagal mengisi data contoh: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  private async clearDemo(): Promise<void> {
    try {
      const count = await deleteDemoData();
      await this.reloadCounts();
      this.setStatus(`${count} sesi contoh dihapus. Sesi asli tidak diubah.`, 'ok');
      this.render();
    } catch (err) {
      this.setStatus(`Gagal menghapus data contoh: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  private async deleteHistory(): Promise<void> {
    const confirmed = window.confirm(
      'Hapus seluruh riwayat latihan di perangkat ini? Jadwal, target, dan pengaturan tetap disimpan. ' +
        'Data di server tidak ikut terhapus.',
    );
    if (!confirmed) return;

    try {
      const count = await deleteWorkoutHistory();
      await this.reloadCounts();
      this.setStatus(`${count} sesi latihan dihapus dari perangkat ini.`, 'ok');
      this.render();
    } catch (err) {
      this.setStatus(`Gagal menghapus: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }
}
