import type { OutMessage, WorkerResult } from '../workers/pose-worker';
import type { ExerciseId } from '../domain/model/exercise-registry';
import type { PoseView } from '../domain/model/pose-config';

/**
 * PoseLandmarkerHelper — jembatan main thread <-> pose-worker.ts.
 *
 * Tanggung jawab:
 *  - lifecycle worker (buat, INIT WASM+model, SET_EXERCISE, terminate)
 *  - antrean kirim frame dengan throttling (kirim hanya bila worker idle)
 *  - callback hasil per frame ke layar Workout
 *
 * BUKAN tanggung jawab helper: menggambar overlay (milik layar, pakai
 * DrawingUtils dari @mediapipe/tasks-vision di main thread).
 */

export interface PoseHelperCallbacks {
  onResult: (result: WorkerResult) => void;
  onError: (message: string) => void;
  /** Laporan kemajuan init (diagnosis bila gagal). */
  onProgress?: (message: string) => void;
}

export interface PoseHelperOptions {
  wasmPath?: string;
  modelPath?: string;
  callbacks: PoseHelperCallbacks;
}

// Basis subfolder hosting (Vite base '/fitdiscipline-app/' saat build,
// '/' saat dev). import.meta.env.BASE_URL selalu diakhiri '/'.
const APP_BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, '');
const DEFAULT_WASM_PATH = `${APP_BASE}/mediapipe/wasm`;
const DEFAULT_MODEL_PATH = `${APP_BASE}/models/pose_landmarker_lite.task`;

export class PoseLandmarkerHelper {
  private worker: Worker | null = null;
  private ready = false;
  private waiters: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];
  private workerBusy = false;
  private disposed = false;

  constructor(private readonly options: PoseHelperOptions) {}

  /** Buat worker + muat WASM + model. Harus selesai sebelum SET_EXERCISE. */
  async init(): Promise<void> {
    if (this.worker) return;
    this.disposed = false;

    // PENTING (Vite): pola `new Worker(new URL(...))` harus INLINE literal —
    // kalau URL-nya ditampung di variabel dulu, Vite tidak mengenalinya
    // sebagai worker dan malah meng-copy file .ts mentah ke dist
    // (browser tidak bisa mengeksekusinya -> worker diam total).
    this.worker = new Worker(new URL('../workers/pose-worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.addEventListener('message', (event: MessageEvent<OutMessage>) => {
      this.handleMessage(event.data);
    });
    this.worker.addEventListener('error', (event: ErrorEvent) => {
      const where = event.filename ? ` (${event.filename}:${event.lineno ?? '?'})` : '';
      this.options.callbacks.onError(`Worker error: ${event.message}${where}`);
      this.flushWaiters(new Error(`${event.message}${where}`));
    });

    await new Promise<void>((resolve, reject) => {
      // Timeout: ubah "diam selamanya" menjadi error yang terlihat.
      const timer = window.setTimeout(() => {
        reject(
          new Error(
            'Worker tidak merespons dalam 90 detik. Kemungkinan: script worker ' +
              'gagal dievaluasi di dalam worker (buka Console F12 untuk error aslinya) ' +
              'atau runtime WASM diblokir browser.',
          ),
        );
      }, 90_000);
      this.waiters.push({
        resolve: () => {
          window.clearTimeout(timer);
          resolve();
        },
        reject: (err: Error) => {
          window.clearTimeout(timer);
          reject(err);
        },
      });
      this.worker?.postMessage({
        type: 'INIT',
        wasmPath: this.options.wasmPath ?? DEFAULT_WASM_PATH,
        modelPath: this.options.modelPath ?? DEFAULT_MODEL_PATH,
      });
    });
  }

  /** Pilih olahraga + posisi kamera (membuat engine rep/durasi baru di worker). */
  async setExercise(exerciseId: ExerciseId, view: PoseView = 'SIDE'): Promise<string> {
    this.assertUsable();
    return new Promise<string>((resolve, reject) => {
      this.waiters.push({
        resolve: () => resolve(exerciseId),
        reject,
      });
      this.worker?.postMessage({ type: 'SET_EXERCISE', exerciseId, view });
    });
  }

  /**
   * Kirim frame untuk inferensi. Mengembalikan false bila worker masih sibuk
   * (frame dilewati — panggil lagi di frame berikutnya, JANGAN antre).
   */
  sendFrame(frame: ImageBitmap, timestampMs: number): boolean {
    if (!this.worker || !this.ready || this.disposed) {
      frame.close();
      return false;
    }
    if (this.workerBusy) {
      frame.close();
      return false;
    }
    this.workerBusy = true;
    this.worker.postMessage({ type: 'DETECT', frame, timestampMs }, [frame]);
    return true;
  }

  /** Reset antar-set (rep sesi dipertahankan di worker). */
  resetSet(): void {
    this.worker?.postMessage({ type: 'RESET' });
  }

  isReady(): boolean {
    return this.ready && !this.disposed;
  }

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    this.flushWaiters(new Error('Helper disposed'));
    this.worker?.terminate();
    this.worker = null;
  }

  /* --------------------------- internal --------------------------- */

  private assertUsable(): void {
    if (!this.worker || this.disposed) {
      throw new Error('PoseLandmarkerHelper belum di-init atau sudah di-dispose.');
    }
  }

  private handleMessage(msg: OutMessage): void {
    switch (msg.type) {
      case 'READY':
        this.ready = true;
        this.flushWaiters(null);
        break;
      case 'EXERCISE_SET':
        this.flushWaiters(null);
        break;
      case 'RESULT':
        this.workerBusy = false;
        this.options.callbacks.onResult(msg.result);
        break;
      case 'BUSY':
        // Seharusnya jarang terjadi karena main thread sudah throttling via
        // workerBusy, tapi tetap ditangani agar flag tidak macet.
        this.workerBusy = false;
        break;
      case 'RESET_DONE':
        break;
      case 'PROGRESS':
        this.options.callbacks.onProgress?.(msg.message);
        break;
      case 'ERROR':
        this.options.callbacks.onError(msg.message);
        this.flushWaiters(new Error(msg.message));
        break;
      default:
        break;
    }
  }

  private flushWaiters(err: Error | null): void {
    const pending = this.waiters;
    this.waiters = [];
    for (const w of pending) {
      if (err) w.reject(err);
      else w.resolve();
    }
  }
}
