import { DrawingUtils, PoseLandmarker } from '@mediapipe/tasks-vision';
import { PoseLandmarkerHelper } from '../../ai/pose-landmarker-helper';
import type { WorkerResult } from '../../workers/pose-worker';
import { RepState } from '../../ai/rep-counter-engine';
import { resolvePoseConfig } from '../../domain/model/pose-config';
import { PoseType, isPoseType } from '../../domain/model/pose-type';
import { seedExercises } from '../../data/local/db';
import { WorkoutRepository } from '../../data/repository';
import {
  getAudioState,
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
 * Kamera default: belakang ('environment') karena push-up/sit-up butuh
 * SIDE-VIEW (HP diletakkan di samping tubuh). Ada tombol ganti kamera.
 * Preview kamera depan di-mirror agar terasa seperti cermin.
 */

export interface WorkoutScreenOptions {
  exerciseId: string;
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
  private stream: MediaStream | null = null;
  private helper: PoseLandmarkerHelper | null = null;
  private drawingUtils: DrawingUtils | null = null;
  private facing: CamFacing = 'environment';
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
  }

  async start(): Promise<void> {
    const exercises = await seedExercises();
    const found = exercises.find((e) => e.id === this.options.exerciseId) ?? null;
    if (!found || !isPoseType(found.poseType)) {
      this.renderError('Olahraga tidak dikenal. Kembali dan pilih Push-Up / Sit-Up.');
      return;
    }
    this.exercise = found;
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
      this.setStatus('model AI OK — mengaktifkan penghitung Push-Up/Sit-Up...');
      await this.helper.setExercise(this.exercise.poseType as PoseType);
    } catch (err) {
      this.showFatal(`Model AI gagal dimuat: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    this.setStatus('AI siap — tunjukkan seluruh tubuh ke kamera.');

    this.running = true;
    this.startedAt = Date.now();
    this.timerId = window.setInterval(() => {
      if (!this.paused) {
        this.elapsedSeconds = Math.floor((Date.now() - this.startedAt) / 1000);
        this.updateHud();
      }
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
    const name = escapeHtml(this.exercise?.name ?? '');
    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">${name}</h2>
        <p class="card__subtitle">Letakkan HP di samping tubuh agar seluruh badan terlihat.</p>
      </section>
      <div class="workout-stage">
        <video class="workout-stage__video" playsinline muted></video>
        <canvas class="workout-stage__canvas"></canvas>
        <div class="rep-counter" id="ws-count">0</div>
        <div class="state-badge" id="ws-state">SIAP</div>
      </div>
      <section class="card">
        <div class="ws-hud" role="status" aria-label="Progres latihan">
          <span class="chip chip--accent" id="ws-progress">Set 1/3 · Rep 0/10</span>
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
    if (this.exercise && result.lastAngleDeg !== null) {
      const cfg = resolvePoseConfig(this.exercise.poseType as PoseType);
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
      progress.textContent =
        `Set ${this.setIndex}/${this.exercise.targetSets} · Rep ${this.setRep}/${this.exercise.targetReps}` +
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
      badge.textContent = STATE_LABEL[this.lastState];
      badge.classList.toggle('state-badge--up', this.lastState === RepState.UP);
      badge.classList.toggle('state-badge--down', this.lastState === RepState.DOWN);
    }
    const pauseBtn = this.root.querySelector<HTMLButtonElement>('#ws-pause');
    if (pauseBtn) pauseBtn.textContent = this.paused ? 'Lanjut' : 'Jeda';
    const audioBadge = this.root.querySelector<HTMLElement>('#ws-audio');
    if (audioBadge) {
      const st = getAudioState();
      audioBadge.textContent = st === 'running' ? '🔊' : st === 'suspended' ? '🔇' : '—';
      audioBadge.title =
        st === 'running' ? 'Audio aktif' : 'Audio terkunci — ketuk Tes Bunyi';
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

    try {
      const repo = new WorkoutRepository();
      await repo.logSession({
        exerciseId: this.exercise.id,
        completedReps: this.totalRep,
        completedSets: Math.min(this.setIndex, this.exercise.targetSets),
        durationSeconds: this.elapsedSeconds,
        isCompleted: true,
      });
    } catch (err) {
      console.warn('[workout] gagal menyimpan sesi:', err);
    }

    // Simpan ringkasan untuk layar Summary, lalu keluar.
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
        }),
      );
    } catch {
      // sessionStorage tidak tersedia — Summary akan menampilkan pesan.
    }
    this.options.onExit();
  }
}
