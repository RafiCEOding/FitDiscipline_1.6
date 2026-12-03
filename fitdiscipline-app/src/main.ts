import './ui/theme/tokens.css';
import { db, seedExercises } from './data/local/db';
import { SyncClient } from './data/remote/sync-client';
import { getTodayReminder, WorkoutRepository, type TodayReminder } from './data/repository';
import { computeUserStats } from './data/stats';
import {
  getAudioState,
  getVolume,
  isMuted,
  playRepSound,
  resumeAudio,
  setMuted,
  setVolume,
} from './core/audio-feedback';
import { loadPreferences } from './core/preferences';
import { applyTheme } from './core/theme';
import { PwaInstallManager } from './core/pwa-install';
import { WorkoutScreen } from './ui/screens/workout-screen';
import { ScheduleScreen } from './ui/screens/schedule-screen';
import { HistoryScreen } from './ui/screens/history-screen';
import { StatsScreen } from './ui/screens/stats-screen';
import { SummaryScreen } from './ui/screens/summary-screen';
import { SettingsScreen } from './ui/screens/settings-screen';
import { isPoseView, type PoseView } from './domain/model/pose-config';
import { cameraTipText, exerciseCountUnit, getExercise } from './domain/model/exercise-registry';

/**
 * Entry point FitDiscipline PWA (BLUEPRINT-PWA.md §7: 7 screen).
 *   - Home (+ kartu pengingat §5 Opsi B + streak + picker target)
 *   - Workout Camera (core) -> Summary
 *   - Schedule / History / Stats
 */

/**
 * URL backend Laragon.
 * Default memakai origin yang sama supaya request same-origin (tanpa CORS).
 * Untuk development, jalankan `npm run dev` lalu set override lewat
 * `?api=http://localhost/fitdiscipline-api` atau edit konstanta di bawah.
 */
const API_BASE_URL = (() => {
  const fromQuery = new URLSearchParams(location.search).get('api');
  if (fromQuery) return fromQuery;
  // Backend Laragon selalu di subfolder /fitdiscipline-api pada host yang
  // sama (tanpa CORS). Port 80 (implisit) dipakai baik saat dev (Vite :5173)
  // maupun saat PWA di-host sebagai subfolder /fitdiscipline-app.
  return `${location.protocol}//${location.hostname}/fitdiscipline-api`;
})();

const syncClient = new SyncClient(API_BASE_URL);

/** Preferensi posisi kamera Push-Up (Samping/Depan) — hanya di perangkat. */
const PUSHUP_VIEW_KEY = 'fitdiscipline:pushup-view';

function getStoredPushUpView(): PoseView {
  try {
    const value = localStorage.getItem(PUSHUP_VIEW_KEY);
    return isPoseView(value) ? value : 'SIDE';
  } catch {
    return 'SIDE';
  }
}

function setStoredPushUpView(view: PoseView): void {
  try {
    localStorage.setItem(PUSHUP_VIEW_KEY, view);
  } catch {
    // localStorage bisa diblokir; abaikan (mode tetap jalan dengan default SIDE).
  }
}

const screenRoot = document.querySelector<HTMLElement>('#screen-root');
const navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.nav-item'));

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

function renderReminderCard(reminder: TodayReminder | null): string {
  if (!reminder) {
    return `
      <section class="card">
        <h2 class="card__title">Jadwal Hari Ini</h2>
        <p class="card__subtitle">Tidak ada latihan terjadwal hari ini.</p>
      </section>`;
  }

  const label = reminder.kind === 'now' ? 'Waktunya latihan!' : `Dalam ${reminder.minutesUntil} menit`;
  return `
    <section class="card reminder-card" role="status">
      <h2 class="card__title">Jadwal Hari Ini</h2>
      <p class="reminder-card__time">${escapeHtml(reminder.timeLabel)}</p>
      <p class="card__subtitle">${escapeHtml(reminder.exerciseName)} &middot; ${escapeHtml(label)}</p>
      <div style="margin-top: var(--space-3); display: flex; gap: var(--space-2);">
        <button type="button" class="btn btn--accent" data-action="start" data-exercise="${escapeHtml(reminder.schedule.exerciseId)}">Mulai Latihan</button>
        <button type="button" class="btn btn--ghost" data-route="schedule">Lihat Jadwal</button>
      </div>
    </section>`;
}

async function renderHome(): Promise<void> {
  if (!screenRoot) return;

  const [exercises, reminder] = await Promise.all([seedExercises(), getTodayReminder()]);
  const sessions = await new WorkoutRepository().getAll().catch(() => []);
  const stats = computeUserStats(sessions);
  const completed = sessions.filter((s) => s.isCompleted);
  const totalReps = completed
    .filter((s) => exerciseCountUnit(s.exerciseId) === 'rep')
    .reduce((a, s) => a + s.completedReps, 0);
  const totalHoldSeconds = completed
    .filter((s) => exerciseCountUnit(s.exerciseId) === 'detik')
    .reduce((a, s) => a + s.completedReps, 0);
  const pushUpView = getStoredPushUpView();
  // Exercise Picker (§7.2): kartu + target set/rep yang bisa diubah inline.
  // Khusus Push-Up ada pemilih posisi kamera Samping/Depan.
  const cards = exercises
    .map((e) => {
      const def = getExercise(e.id);
      const hasFrontView = !!def?.views.FRONT;
      const activeView: PoseView = hasFrontView ? pushUpView : 'SIDE';
      const viewPicker = hasFrontView
        ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:12px;">
          <span style="font-size:14px;color:var(--color-text-muted);">Posisi kamera:</span>
          <button type="button" class="tab${pushUpView === 'SIDE' ? ' tab--active' : ''}" data-view="SIDE">Samping</button>
          <button type="button" class="tab${pushUpView === 'FRONT' ? ' tab--active' : ''}" data-view="FRONT">Depan</button>
        </div>
        <p class="card__subtitle" style="margin-top:6px;">${escapeHtml(cameraTipText(e.id, activeView))}</p>`
        : '';
      const icon = def?.icon ? `${def.icon} ` : '';
      const accentClass = `card--${e.id.toLowerCase().replace(/_/g, '-')}`;
      const unit = exerciseCountUnit(e.id);
      return `
      <section class="card ${accentClass}">
        <h2 class="card__title">${icon}${escapeHtml(e.name)}</h2>
        <p class="card__subtitle">Target: ${e.targetSets} set &times; ${e.targetReps} ${unit}</p>
        ${viewPicker}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:end;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;">Set
            <input type="number" min="1" max="10" value="${e.targetSets}" data-target-sets="${escapeHtml(e.id)}"
              style="width:72px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;">${unit === 'detik' ? 'Detik/set' : 'Rep/set'}
            <input type="number" min="1" max="${unit === 'detik' ? 600 : 100}" value="${e.targetReps}" data-target-reps="${escapeHtml(e.id)}"
              style="width:88px;" />
          </label>
          <button type="button" class="btn btn--ghost" data-action="save-target" data-exercise="${escapeHtml(e.id)}">Simpan target</button>
          <button type="button" class="btn btn--primary" data-action="start" data-exercise="${escapeHtml(e.id)}">Mulai ▶</button>
        </div>
      </section>`;
    })
    .join('');

  screenRoot.innerHTML = `
    <div class="home-toolbar">
      <button type="button" class="btn btn--ghost" id="audio-test-btn">🔊 Cek suara sebelum latihan</button>
      <span class="home-toolbar__result" id="audio-test-result"></span>
    </div>
    <section class="card hero">
      <h2 class="card__title">Halo, tetap disiplin hari ini! 🔥</h2>
      <p class="card__subtitle"><span class="hero__number">${stats.currentStreak} hari</span> streak ·
        ${stats.totalWorkouts} sesi · ${totalReps} rep${totalHoldSeconds > 0 ? ` · ${totalHoldSeconds} detik tahan` : ''}</p>
    </section>
    <section class="card">
      <h2 class="card__title">Mulai Latihan Cepat</h2>
      <p class="card__subtitle">Satu alur: pilih olahraga &rarr; atur target (opsional) &rarr; tekan Mulai.</p>
      <ol class="flow-list">
        <li>Pilih olahraga yang diinginkan; bila ada pilihan posisi kamera, sesuaikan.</li>
        <li>Ubah Set / target bila perlu, lalu tekan <b>Simpan target</b>.</li>
        <li>Tekan <b>Mulai</b> dan ikuti petunjuk posisi HP.</li>
      </ol>
    </section>
    ${renderReminderCard(reminder)}
    ${cards}
    <section class="card" id="diagnostics">
      <h2 class="card__title">Status Koneksi Backend</h2>
      <p class="card__subtitle">Sedang mengecek...</p>
    </section>`;

  screenRoot.querySelectorAll<HTMLButtonElement>('[data-action="save-target"]').forEach((btn) => {
    btn.addEventListener('click', () => void saveTarget(btn.dataset.exercise ?? ''));
  });
  screenRoot.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view: PoseView = btn.dataset.view === 'FRONT' ? 'FRONT' : 'SIDE';
      setStoredPushUpView(view);
      void renderHome();
    });
  });
  screenRoot.querySelector('#audio-test-btn')?.addEventListener('click', () => void testSound());

  await renderDiagnostics();
}

async function testSound(): Promise<void> {
  if (!screenRoot) return;
  const out = screenRoot.querySelector<HTMLElement>('#audio-test-result');
  // Dipanggil dari tap user -> unlock di dalam gesture, lalu bunyikan nada rep.
  const ok = await resumeAudio();
  const canPlay = ok && !isMuted() && getVolume() > 0;
  if (canPlay) playRepSound();
  if (!out) return;
  if (isMuted()) {
    out.textContent = 'Audio sedang mute — matikan lewat Pengaturan untuk mendengar tes.';
  } else if (getVolume() <= 0) {
    out.textContent = 'Volume 0% — naikkan volume lewat Pengaturan untuk mendengar tes.';
  } else {
    out.textContent =
      getAudioState() === 'running'
        ? 'Beep dimainkan — kalau tidak terdengar, cek volume media / izin Suara situs.'
        : 'Audio terkunci browser — coba ketuk lagi, lalu cek izin Suara situs.';
  }
}

async function saveTarget(exerciseId: string): Promise<void> {
  if (!screenRoot) return;
  const setsIn = screenRoot.querySelector<HTMLInputElement>(`[data-target-sets="${exerciseId}"]`);
  const repsIn = screenRoot.querySelector<HTMLInputElement>(`[data-target-reps="${exerciseId}"]`);
  const sets = Math.max(1, Math.min(10, Number(setsIn?.value ?? 3)));
  const reps = Math.max(1, Math.min(100, Number(repsIn?.value ?? 10)));
  await db.exercises.update(exerciseId, {
    targetSets: Number.isNaN(sets) ? 3 : sets,
    targetReps: Number.isNaN(reps) ? 10 : reps,
  });
  await renderHome();
}

async function renderDiagnostics(): Promise<void> {
  const box = document.querySelector<HTMLElement>('#diagnostics .card__subtitle');
  if (!box) return;

  const health = await syncClient.health();
  const target = `${API_BASE_URL}/api/health`;
  box.textContent = health.ok
    ? `BASE_URL = ${target} — server OK, database ${health.db}`
    : `BASE_URL = ${target} — TIDAK TERHUBUNG: ${health.message ?? 'tidak diketahui'}`;
}

async function renderSimpleScreen(
  kind: 'schedule' | 'history' | 'stats' | 'summary' | 'settings',
): Promise<void> {
  if (!screenRoot) return;
  // Error boundary: kegagalan load layar (mis. query DB) ditampilkan sebagai
  // pesan, bukan halaman kosong tanpa penjelasan.
  try {
    await renderSimpleScreenInner(kind);
  } catch (err) {
    console.error(`[nav] gagal membuka layar ${kind}:`, err);
    if (screenRoot) {
      screenRoot.innerHTML = `
        <section class="card">
          <h2 class="card__title">Layar gagal dimuat</h2>
          <p class="card__subtitle">${escapeHtml(err instanceof Error ? err.message : String(err))}</p>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn--primary" data-route="home">Kembali ke Home</button>
          </div>
        </section>`;
    }
  }
}

async function renderSimpleScreenInner(
  kind: 'schedule' | 'history' | 'stats' | 'summary' | 'settings',
): Promise<void> {
  if (!screenRoot) return;
  if (kind === 'schedule') {
    const screen = new ScheduleScreen(screenRoot);
    activeScreen = screen;
    await screen.start();
  } else if (kind === 'history') {
    const screen = new HistoryScreen(screenRoot);
    activeScreen = screen;
    await screen.start();
  } else if (kind === 'stats') {
    const screen = new StatsScreen(screenRoot);
    activeScreen = screen;
    await screen.start();
  } else if (kind === 'settings') {
    const screen = new SettingsScreen(screenRoot);
    activeScreen = screen;
    await screen.start();
  } else {
    const screen = new SummaryScreen(screenRoot, {
      onHome: () => void navigate('home'),
      onHistory: () => void navigate('history'),
      onRetry: (exerciseId: string) => void navigate('workout', exerciseId),
    });
    activeScreen = screen;
    await screen.start();
  }
}

function setActiveRoute(route: string): void {
  for (const btn of navButtons) {
    if (btn.dataset.route === route) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
}

/** Layar aktif yang perlu di-destroy saat pindah (mis. matikan kamera). */
let activeScreen: { destroy: () => void } | null = null;

function teardownActiveScreen(): void {
  activeScreen?.destroy();
  activeScreen = null;
  if (screenRoot) screenRoot.innerHTML = '';
}

async function navigate(route: string, exerciseId?: string, view: PoseView = 'SIDE'): Promise<void> {
  // Pindah layar = hancurkan layar lama dulu (kamera/worker ikut berhenti).
  teardownActiveScreen();
  setActiveRoute(route);

  if (route === 'home') {
    await renderHome();
  } else if (route === 'workout' && exerciseId) {
    const screen = new WorkoutScreen(screenRoot as HTMLElement, {
      exerciseId,
      view,
      // Selesai / keluar workout -> Summary (§7.7). Summary kosong
      // menangani kasus keluar tanpa sesi (tombol Kembali).
      onExit: () => void navigate('summary'),
    });
    activeScreen = screen;
    // Bottom nav disembunyikan selama workout agar tidak tertukar.
    setActiveRoute('');
    await screen.start();
  } else if (
    route === 'schedule' ||
    route === 'history' ||
    route === 'stats' ||
    route === 'summary' ||
    route === 'settings'
  ) {
    await renderSimpleScreen(route);
  } else {
    await navigate('home');
  }
}

/* --------------------------- boot --------------------------- */

function isStandaloneDisplay(): boolean {
  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || standaloneNavigator.standalone === true;
}

async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  // Basis subfolder hosting (Vite base). Dev = '/', hosting Laragon =
  // '/fitdiscipline-app'. Selalu diakhiri '/'.
  const base = (import.meta.env.BASE_URL as string) || '/';
  try {
    await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  } catch (err) {
    console.warn('[pwa] gagal mendaftarkan service worker:', err);
  }
}

function wireEvents(): void {
  for (const btn of navButtons) {
    btn.addEventListener('click', () => {
      const route = btn.dataset.route ?? 'home';
      void navigate(route);
    });
  }

  // Delegasi untuk tombol di dalam konten (kartu pengingat & kartu olahraga).
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;

    // AudioContext hanya boleh berbunyi setelah ada interaksi user.
    void resumeAudio();

    const routeBtn = target?.closest<HTMLElement>('[data-route]');
    if (routeBtn) {
      void navigate(routeBtn.dataset.route ?? 'home');
      return;
    }

    const startBtn = target?.closest<HTMLElement>('[data-action="start"]');
    if (startBtn) {
      const exerciseId = startBtn.dataset.exercise;
      if (!exerciseId) return;
      const def = getExercise(exerciseId);
      const view: PoseView = def?.views.FRONT ? getStoredPushUpView() : 'SIDE';
      void navigate('workout', exerciseId, view);
      return;
    }
  });
}

async function main(): Promise<void> {
  const prefs = loadPreferences();
  setMuted(prefs.audioMuted);
  setVolume(prefs.audioVolume);
  applyTheme(prefs.theme);

  const installButton = document.querySelector<HTMLButtonElement>('#install-btn');
  const installManager = new PwaInstallManager(
    window,
    (state) => {
      if (installButton) installButton.hidden = !state.canInstall;
    },
    isStandaloneDisplay(),
  );
  installManager.start();
  installButton?.addEventListener('click', () => void installManager.promptInstall());

  await registerServiceWorker();
  wireEvents();
  await navigate('home');

  // Pengingat dihitung ulang saat app kembali terlihat (visibilitychange),
  // karena tidak ada alarm/notifikasi latar (§5 Opsi B).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void navigate('home');
  });
}

void main();
