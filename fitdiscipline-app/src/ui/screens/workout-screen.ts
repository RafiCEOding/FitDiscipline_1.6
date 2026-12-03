import { DrawingUtils, PoseLandmarker } from '@mediapipe/tasks-vision';
import { PoseLandmarkerHelper } from '../../ai/pose-landmarker-helper';
import type { WorkerResult } from '../../workers/pose-worker';
import { RepState } from '../../ai/rep-counter-engine';
import { HoldClock } from '../../ai/hold-clock';
import { FormScoreTracker } from '../../ai/form-score';
import type { PoseView } from '../../domain/model/pose-config';
import {
  cameraTipText,
  getExercise,
  isExerciseId,
  resolveExerciseConfig,
  type ExerciseId,
} from '../../domain/model/exercise-registry';
import { seedExercises } from '../../data/local/db';
import { WorkoutRepository } from '../../data/repository';
import { isNewRepRecord } from '../../data/stats';
import {
  getAudioState,
  getVolume,
  isMuted,
  playFormWarningSound,
  playRepSound,
  playSetCompleteSound,
  playWorkoutDoneSound,
  resumeAudio,
} from '../../core/audio-feedback';
import type { Exercise } from '../../domain/model';

/**
 * WorkoutScreen — layar kamera + rep counter (BLUEPRINT-PWA.md §7.4, CORE).
 *
 * Alur: getUserMedia -> <video> -> requestVideoFrameCallback ->
 * createImageBitmap -> pose-worker (MediaPipe + RepCounterEngine) ->
 * RESULT -> overlay canvas + counter + bunyi (SUARA saja, tanpa getar).
 *
 * Kamera default: belakang ('environment') karena Push-Up/Sit-Up/Squat/Plank
 * butuh SIDE-VIEW (HP diletakkan di samping tubuh). Ada tombol ganti kamera.
 * Preview kamera depan di-mirror agar terasa seperti cermin.
 */

export interface WorkoutScreenOptions {
  exerciseId: string;
  /** Posisi kamera untuk Push-Up ('SIDE' default, 'FRONT' tampak depan). */
  view?: PoseView;
  onExit: () => void;
}

type CamFacing = 'environment' | 'user';

const STATE_LABEL: Record<RepState, string> = {
  [RepState.IDLE]: 'SIAP',
  [RepState.MOVING_UP]: 'BERGERAK',
  [RepState.UP]: 'POSISI ATAS',
  [RepState.MOVING_DOWN]: 'BERGERAK',
  [RepState.DOWN]: 'POSISI BAWAH',
};

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${`${m}`.padStart(2, '0')}:${`${s}`.padStart(2, '0')}`;
}

/**
 * Terjemahkan error kamera teknis menjadi instruksi yang bisa ditindaklanjuti
 * user (bahasa Indonesia). Nama error mengikuti spec Media Capture.
 */
function friendlyCameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  switch (name) {
    case 'NotAllowedError':
      return (
        'Izin kamera ditolak. Ketuk ikon gembok di address bar → Izin → Kamera = Izinkan, ' +
        'lalu muat ulang halaman dan coba lagi.'
      );
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Tidak ada kamera yang cocok di perangkat ini. Coba ketuk Ganti Kamera.';
    case 'NotReadableError':
      return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi kamera lain lalu coba lagi.';
    case 'SecurityError':
      return 'Browser memblokir kamera di alamat ini (tidak aman). Aktifkan flag insecure-origin untuk origin ini (lihat panduan).';
    case 'AbortError':
      return 'Pembukaan kamera dibatalkan. Coba lagi.';
    default:
      return err instanceof Error && err.message
        ? `Kamera tidak bisa dibuka: ${err.message}`
        : 'Kamera tidak bisa dibuka. Pastikan izin diberikan dan tidak dipakai aplikasi lain.';
  }
}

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

export class WorkoutScreen {
  private root: HTMLElement;
  private exercise: Exercise | null = null;
  private exerciseId: ExerciseId | null = null;
  private stream: MediaStream | null = null;
  private helper: PoseLandmarkerHelper | null = null;
  private drawingUtils: DrawingUtils | null = null;
  private facing: CamFacing = 'environment';
  private readonly view: PoseView;
  private running = false;
  private paused = false;
  private destroyed = false;
  private timerId: number | null = null;
  private elapsedSeconds = 0;
  private startedAt = 0;
  private setIndex = 1;
  private setRep = 0;
  private totalRep = 0;
  private lastState: RepState = RepState.IDLE;
  private isDuration = false;
  private holdClock: HoldClock | null = null;
  private formValid = false;
  private lastResultAt = 0;
  private formScore = new FormScoreTracker();

  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(
    container: HTMLElement,
    private readonly options: WorkoutScreenOptions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'workout';
    container.appendChild(this.root);
    this.view = this.options.view ?? 'SIDE';
  }

  async start(): Promise<void> {
    const exercises = await seedExercises();
    const found = exercises.find((e) => e.id === this.options.exerciseId) ?? null;
    if (!found || !isExerciseId(found.id)) {
      this.renderError('Olahraga tidak dikenal. Kembali dan pilih olahraga yang tersedia.');
      return;
    }
    this.exercise = found;
    this.exerciseId = found.id;
    const def = getExercise(found.id);
    this.isDuration = def?.countType === 'duration';
    this.holdClock = this.isDuration ? new HoldClock(found.targetReps) : null;
    // Varian FRONT (saat ini Push-Up): HP menghadap pengguna -> kamera depan
    // secara default. Pengguna tetap bisa ganti ke kamera belakang.
    if (resolveExerciseConfig(found.id, this.view).view === 'FRONT') {
      this.facing = 'user';
    }
    this.renderShell();
    this.setStatus('membuka kamera...');

    try {
      await this.openCamera();
    } catch (err) {
      this.renderError(friendlyCameraError(err));
      return;
    }
    this.setStatus('kamera OK — memuat model AI (~17 MB, pertama kali agak lama)...');

    try {
      await resumeAudio();
      this.helper = new PoseLandmarkerHelper({
        callbacks: {
          onResult: (r) => this.handleResult(r),
          onError: (m) => this.showFatal(`AI gagal: ${m}`),
          onProgress: (m) => this.setStatus(`AI: ${m}`),
        },
      });
      await this.helper.init();
      this.setStatus(`model AI OK — mengaktifkan penghitung ${def?.name ?? 'olahraga'}...`);
      await this.helper.setExercise(found.id, this.view);
    } catch (err) {
      this.showFatal(`Model AI gagal dimuat: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    this.setStatus(
      this.isDuration
        ? 'AI siap — masuk posisi dan tahan dengan form lurus.'
        : 'AI siap — tunjukkan seluruh tubuh ke kamera.',
    );

    this.running = true;
    this.startedAt = Date.now();
    this.formScore.reset();
    this.timerId = window.setInterval(() => {
      if (this.paused) return;
      this.elapsedSeconds = Math.floor((Date.now() - this.startedAt) / 1000);
      // Olahraga durasi: detik hanya maju saat frame terakhir masih valid
      // (mencegah timer jalan terus saat kamera/AI berhenti memberi hasil).
      if (this.isDuration && this.running && this.formValid && Date.now() - this.lastResultAt < 1500) {
        this.advanceHoldSecond();
      }
      this.updateHud();
    }, 1000);

    this.loop();
  }

  destroy(): void {
    this.destroyed = true;
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopStream();
    this.helper?.dispose();
    this.helper = null;
    this.root.remove();
  }

  /* ------------------------------ kamera ------------------------------ */

  private async openCamera(): Promise<void> {
    this.stopStream();

    // Pre-check: di http://IP-LAN (bukan secure context) browser MENYEMBUNYIKAN
    // getUserMedia sepenuhnya. Tanpa cek ini user hanya dapat TypeError samar.
    if (!window.isSecureContext) {
      throw new Error(
        'Alamat ini tidak dianggap aman oleh browser sehingga kamera diblokir total. ' +
          'Di Chrome HP: buka chrome://flags → "Insecure origins treated as secure" → ' +
          `isi ${location.origin} → Enabled → Relaunch, lalu buka ulang halaman ini.`,
      );
    }
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      throw new Error(
        'Browser ini tidak menyediakan akses kamera di halaman ini. ' +
          'Gunakan Chrome versi terbaru dan pastikan membuka lewat alamat yang benar.',
      );
    }

    const constraints: MediaStreamConstraints = {
      video: {
        facingMode: { ideal: this.facing },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      // Fallback: kamera apa pun yang tersedia (mis. HP tanpa kamera belakang).
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } catch (err) {
        throw new Error(friendlyCameraError(err));
      }
    }

    if (!this.video) throw new Error('Elemen video belum siap.');
    this.video.srcObject = this.stream;
    try {
      await this.video.play();
    } catch (err) {
      throw new Error(friendlyCameraError(err));
    }

    this.syncCanvasSize();
    this.applyMirror();
  }

  private stopStream(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.video) this.video.srcObject = null;
  }

  private async switchCamera(): Promise<void> {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    try {
      await this.openCamera();
    } catch (err) {
      this.showFatal(`Gagal ganti kamera: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /* ------------------------------ render ------------------------------ */

  private renderShell(): void {
    const def = this.exerciseId ? getExercise(this.exerciseId) : undefined;
    const name = escapeHtml(this.exercise?.name ?? def?.name ?? '');
    const isFront = this.exerciseId
      ? resolveExerciseConfig(this.exerciseId, this.view).view === 'FRONT'
      : false;
    const viewLabel = isFront ? ' · Posisi Depan' : '';
    const placement = this.exerciseId ? cameraTipText(this.exerciseId, this.view) : '';
    const formTip = def?.formTips ?? '';
    const targetSets = this.exercise?.targetSets ?? 3;
    const targetValue = this.exercise?.targetReps ?? 0;
    const initialProgress = this.isDuration
      ? `Set 1/${targetSets} · Tahan 0/${targetValue} detik`
      : `Set 1/${targetSets} · Rep 0/${targetValue}`;
    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">${name}${viewLabel}</h2>
        <p class="card__subtitle">${escapeHtml(placement)}</p>
        ${formTip ? `<p class="card__subtitle" style="margin-top:6px;">${escapeHtml(formTip)}</p>` : ''}
      </section>
      <div class="workout-stage">
        <video class="workout-stage__video" playsinline muted></video>
        <canvas class="workout-stage__canvas"></canvas>
        <div class="rep-counter" id="ws-count">0</div>
        <div class="state-badge" id="ws-state">${this.isDuration ? 'MENUNGGU FORM' : 'SIAP'}</div>
      </div>
      <section class="card">
        <div class="ws-hud" role="status" aria-label="Progres latihan">
          <span class="chip chip--accent" id="ws-progress">${initialProgress}</span>
          <span class="chip">⏱ <span id="ws-timer">00:00</span></span>
          <span class="chip">∠ <span id="ws-angle">-</span></span>
          <span class="chip"><span id="ws-audio">…</span></span>
        </div>
        <p class="card__subtitle" id="ws-status">Status: menyiapkan...</p>
        <div style="display:flex; gap: var(--space-2); margin-top: var(--space-3); flex-wrap: wrap;">
          <button type="button" class="btn btn--ghost" id="ws-pause">Jeda</button>
          <button type="button" class="btn btn--ghost" id="ws-cam">Ganti Kamera</button>
          <button type="button" class="btn btn--ghost" id="ws-sound">Tes Bunyi</button>
          <button type="button" class="btn btn--primary" id="ws-next">Set Berikutnya</button>
          <button type="button" class="btn btn--accent" id="ws-stop">Selesai</button>
        </div>
      </section>
      <section class="card" id="ws-error" hidden>
        <h2 class="card__title">Terjadi masalah</h2>
        <p class="card__subtitle" id="ws-error-msg"></p>
        <div style="margin-top: var(--space-3);">
          <button type="button" class="btn btn--primary" id="ws-back">Kembali</button>
        </div>
      </section>`;

    this.video = this.root.querySelector('.workout-stage__video');
    this.canvas = this.root.querySelector('.workout-stage__canvas');
    this.ctx = this.canvas?.getContext('2d') ?? null;
    if (this.ctx) this.drawingUtils = new DrawingUtils(this.ctx);

    this.root.querySelector('#ws-pause')?.addEventListener('click', () => this.togglePause());
    this.root.querySelector('#ws-cam')?.addEventListener('click', () => void this.switchCamera());
    this.root.querySelector('#ws-sound')?.addEventListener('click', () => void this.testSound());
    this.root.querySelector('#ws-next')?.addEventListener('click', () => this.nextSet());
    this.root.querySelector('#ws-stop')?.addEventListener('click', () => void this.finish());
    this.root.querySelector('#ws-back')?.addEventListener('click', () => this.options.onExit());
  }

  private renderError(message: string): void {
    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Tidak bisa memulai latihan</h2>
        <p class="card__subtitle">${escapeHtml(message)}</p>
        <div style="margin-top: var(--space-3);">
          <button type="button" class="btn btn--primary" id="ws-back">Kembali</button>
        </div>
      </section>`;
    this.root.querySelector('#ws-back')?.addEventListener('click', () => this.options.onExit());
  }

  /** Tulis status tahap ke layar (untuk diagnosis: macet di tahap mana). */
  private setStatus(text: string): void {
    if (this.destroyed) return;
    const el = this.root.querySelector<HTMLElement>('#ws-status');
    if (el) el.textContent = `Status: ${text}`;
  }

  private showFatal(message: string): void {
    if (this.destroyed) return;
    this.running = false;
    // Tampilkan di kartu error DAN di baris status (status tidak boleh basi).
    const status = this.root.querySelector<HTMLElement>('#ws-status');
    if (status) status.textContent = `Status: GAGAL — ${message}`;
    const box = this.root.querySelector<HTMLElement>('#ws-error');
    const msg = this.root.querySelector<HTMLElement>('#ws-error-msg');
    if (box && msg) {
      msg.textContent = message;
      box.hidden = false;
    }
  }

  private applyMirror(): void {
    // Kamera depan di-mirror seperti cermin; belakang tidak.
    const mirror = this.facing === 'user' ? 'scaleX(-1)' : 'none';
    if (this.video) this.video.style.transform = mirror;
    if (this.canvas) this.canvas.style.transform = mirror;
  }

  private syncCanvasSize(): void {
    if (!this.video || !this.canvas) return;
    const w = this.video.videoWidth || 640;
    const h = this.video.videoHeight || 480;
    this.canvas.width = w;
    this.canvas.height = h;
  }

  /* --------------------------- frame loop --------------------------- */

  private loop(): void {
    if (this.destroyed || !this.running) return;

    const video = this.video;
    if (video && !video.paused && !video.ended && video.readyState >= 2 && !this.paused) {
      void this.sendCurrentFrame(video);
    }

    const rvfc = (video as unknown as {
      requestVideoFrameCallback?: (cb: () => void) => number;
    })?.requestVideoFrameCallback;
    if (typeof rvfc === 'function' && video) {
      rvfc.call(video, () => this.loop());
    } else {
      window.requestAnimationFrame(() => this.loop());
    }
  }

  private async sendCurrentFrame(video: HTMLVideoElement): Promise<void> {
    if (!this.helper?.isReady()) return;
    try {
      const frame = await createImageBitmap(video);
      this.helper.sendFrame(frame, performance.now());
    } catch {
      // Frame sesekali gagal dibuat (mis. video belum siap) — lewati saja.
    }
  }

  /* ----------------------------- hasil AI ----------------------------- */

  private handleResult(result: WorkerResult): void {
    if (this.destroyed || !this.running) return;

    this.drawOverlay(result);
    this.lastState = result.state;
    this.lastResultAt = Date.now();
    this.formScore.record(
      this.isDuration
        ? result.formValid === true
        : result.formValid ?? (result.lastAngleDeg !== null),
    );

    if (this.isDuration) {
      const wasValid = this.formValid;
      this.formValid = result.formValid === true;
      if (wasValid && !this.formValid) {
        playFormWarningSound();
        this.setStatus('Form rusak — timer berhenti. Luruskan bahu–pinggul–pergelangan kaki.');
      } else if (!wasValid && this.formValid) {
        this.setStatus(
          this.setRep > 0 ? 'Form baik — timer berjalan lagi.' : 'Form baik — timer berjalan.',
        );
      }
      const countEl = this.root.querySelector<HTMLElement>('#ws-count');
      if (countEl) countEl.textContent = `${this.setRep}`;
      this.updateHud(result.lastAngleDeg);
      return;
    }

    const countEl = this.root.querySelector<HTMLElement>('#ws-count');
    // Angka besar = progres set berjalan (target mis. 10); total ada di baris progres.
    if (countEl) countEl.textContent = `${this.setRep}`;

    if (result.repJustCompleted) {
      this.setRep += 1;
      this.totalRep += 1;
      playRepSound();
      // Animasi pop pada angka rep (class .rep-pop di tokens.css).
      if (countEl) {
        countEl.classList.remove('rep-pop');
        void countEl.offsetWidth;
        countEl.classList.add('rep-pop');
      }
      this.updateHud();

      const target = this.exercise?.targetReps ?? 0;
      if (this.setRep >= target && target > 0) {
        playSetCompleteSound();
        void this.advanceSetOrFinish();
      }
    }

    this.updateHud(result.lastAngleDeg);
  }

  /** Satu detik hold valid (dipanggil interval 1 detik). */
  private advanceHoldSecond(): void {
    if (!this.holdClock) return;
    const reached = this.holdClock.tick(true);
    this.setRep = this.holdClock.currentSeconds;
    this.totalRep += 1;
    const countEl = this.root.querySelector<HTMLElement>('#ws-count');
    if (countEl) countEl.textContent = `${this.setRep}`;
    if (reached) {
      playSetCompleteSound();
      // Hentikan hitungan sampai frame valid berikutnya (set baru).
      this.formValid = false;
      void this.advanceSetOrFinish();
    }
  }

  private drawOverlay(result: WorkerResult): void {
    if (!this.ctx || !this.canvas || !this.drawingUtils || !result.landmarks) return;

    const { width: W, height: H } = this.canvas;
    this.ctx.clearRect(0, 0, W, H);

    this.drawingUtils.drawConnectors(result.landmarks, PoseLandmarker.POSE_CONNECTIONS, {
      color: '#00FFAA',
      lineWidth: 3,
    });
    this.drawingUtils.drawLandmarks(result.landmarks, {
      color: '#FF5500',
      radius: 3,
    });

    // Angka sudut utama di dekat titik B (tengah sudut).
    if (this.exerciseId && result.lastAngleDeg !== null) {
      const cfg = resolveExerciseConfig(this.exerciseId, this.view);
      const b = result.landmarks[cfg.primaryAngle.b];
      if (b) {
        const x = b.x * W;
        const y = b.y * H;
        const label = `${Math.round(result.lastAngleDeg)}°`;
        this.ctx.save();
        if (this.facing === 'user') {
          // Canvas di-mirror via CSS; gambar teks pre-mirror agar terbaca normal.
          this.ctx.translate(W, 0);
          this.ctx.scale(-1, 1);
        }
        this.ctx.font = 'bold 22px system-ui, sans-serif';
        this.ctx.fillStyle = '#FFFF00';
        this.ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        this.ctx.lineWidth = 4;
        const tx = this.facing === 'user' ? W - x : x;
        this.ctx.strokeText(label, tx + 10, y - 10);
        this.ctx.fillText(label, tx + 10, y - 10);
        this.ctx.restore();
      }
    }
  }

  private updateHud(angleDeg: number | null = null): void {
    if (!this.exercise) return;
    const progress = this.root.querySelector<HTMLElement>('#ws-progress');
    if (progress) {
      progress.textContent = this.isDuration
        ? `Set ${this.setIndex}/${this.exercise.targetSets} · Tahan ${this.setRep}/${this.exercise.targetReps} detik` +
          ` · Total ${this.totalRep} detik`
        : `Set ${this.setIndex}/${this.exercise.targetSets} · Rep ${this.setRep}/${this.exercise.targetReps}` +
          ` · Total ${this.totalRep}`;
    }
    const timer = this.root.querySelector<HTMLElement>('#ws-timer');
    if (timer) timer.textContent = formatDuration(this.elapsedSeconds);
    if (angleDeg !== null) {
      const angle = this.root.querySelector<HTMLElement>('#ws-angle');
      if (angle) angle.textContent = `${Math.round(angleDeg)}°`;
    }
    const badge = this.root.querySelector<HTMLElement>('#ws-state');
    if (badge) {
      if (this.isDuration) {
        badge.textContent = this.formValid ? 'FORM BAIK' : 'FORM RUSAK';
        badge.classList.toggle('state-badge--up', this.formValid);
        badge.classList.toggle('state-badge--down', !this.formValid);
      } else {
        badge.textContent = STATE_LABEL[this.lastState];
        badge.classList.toggle('state-badge--up', this.lastState === RepState.UP);
        badge.classList.toggle('state-badge--down', this.lastState === RepState.DOWN);
      }
    }
    const pauseBtn = this.root.querySelector<HTMLButtonElement>('#ws-pause');
    if (pauseBtn) pauseBtn.textContent = this.paused ? 'Lanjut' : 'Jeda';
    const audioBadge = this.root.querySelector<HTMLElement>('#ws-audio');
    if (audioBadge) {
      const st = getAudioState();
      if (isMuted() || getVolume() <= 0) {
        audioBadge.textContent = '🔇';
        audioBadge.title = isMuted() ? 'Audio mute — atur di Pengaturan' : 'Volume 0% — atur di Pengaturan';
      } else {
        audioBadge.textContent = st === 'running' ? '🔊' : st === 'suspended' ? '🔇' : '—';
        audioBadge.title =
          st === 'running' ? 'Audio aktif' : 'Audio terkunci — ketuk Tes Bunyi';
      }
    }
  }

  /* --------------------------- kontrol sesi --------------------------- */

  private togglePause(): void {
    this.paused = !this.paused;
    this.updateHud();
  }

  /** Unlock audio di dalam gesture + bunyikan nada rep sebagai diagnosis. */
  private async testSound(): Promise<void> {
    const ok = await resumeAudio();
    if (ok) playRepSound();
    this.updateHud();
  }

  private nextSet(): void {
    if (!this.exercise) return;
    this.helper?.resetSet();
    this.holdClock?.reset();
    this.formValid = false;
    this.setRep = 0;
    this.setIndex = Math.min(this.setIndex + 1, this.exercise.targetSets);
    this.updateHud();
  }

  private async advanceSetOrFinish(): Promise<void> {
    if (!this.exercise) return;
    if (this.setIndex >= this.exercise.targetSets) {
      await this.finish();
    } else {
      this.nextSet();
    }
  }

  private async finish(): Promise<void> {
    if (!this.exercise) {
      this.options.onExit();
      return;
    }
    this.running = false;
    playWorkoutDoneSound();

    let recordNew = false;
    try {
      const repo = new WorkoutRepository();
      const previousSessions = await repo.getAll().catch(() => null);
      const saved = await repo.logSession({
        exerciseId: this.exercise.id,
        completedReps: this.totalRep,
        completedSets: Math.min(this.setIndex, this.exercise.targetSets),
        durationSeconds: this.elapsedSeconds,
        isCompleted: true,
      });
      recordNew = previousSessions !== null && isNewRepRecord(saved, previousSessions);
    } catch (err) {
      console.warn('[workout] gagal menyimpan sesi:', err);
    }

    try {
      sessionStorage.setItem(
        'fitdiscipline:last-summary',
        JSON.stringify({
          exerciseId: this.exercise.id,
          exerciseName: this.exercise.name,
          totalRep: this.totalRep,
          sets: Math.min(this.setIndex, this.exercise.targetSets),
          durationSeconds: this.elapsedSeconds,
          finishedAt: Date.now(),
          recordNew,
          formScore: this.formScore.score,
        }),
      );
    } catch {
      // sessionStorage tidak tersedia — Summary akan menampilkan pesan.
    }
    this.options.onExit();
  }
}
