/**
 * pose-worker.ts — MediaPipe PoseLandmarker + RepCounterEngine di Web Worker.
 *
 * BLUEPRINT-PWA.md §6 + §9: inferensi WAJIB di worker agar UI thread tidak
 * freeze (detectForVideo bersifat sinkron/blocking).
 *
 * Protokol pesan (main thread <-> worker):
 *   IN  { type: 'INIT', wasmPath: string, modelPath: string }
 *   OUT { type: 'READY' } | { type: 'ERROR', message: string }
 *
 *   IN  { type: 'SET_EXERCISE', exerciseId: string, view?: 'SIDE' | 'FRONT' }
 *   OUT { type: 'EXERCISE_SET', exerciseId: string, displayName: string }
 *
 *   IN  { type: 'DETECT', frame: ImageBitmap, timestampMs: number }
 *   OUT { type: 'RESULT', result: WorkerResult }
 *       { type: 'BUSY' }  — frame dilewati karena worker masih memproses
 *                           (main thread harus throttling, bukan antre)
 *
 *   IN  { type: 'RESET' }  — antar-set (rep sesi dipertahankan)
 *   OUT { type: 'RESET_DONE' }
 *
 * Catatan:
 * - delegate CPU = paling kompatibel di semua HP. GPU hanya bila terbukti
 *   stabil saat QA (bisa ditambah sebagai opsi, bukan default).
 * - WASM + model di-host LOKAL (public/), bukan CDN — supaya Service Worker
 *   bisa cache dan app jalan offline (§9).
 */

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { RepCounterEngine, type RepResult } from '../ai/rep-counter-engine';
import { HoldEngine } from '../ai/hold-engine';
import {
  getExercise,
  isExerciseId,
  resolveExerciseConfig,
  type ExerciseId,
} from '../domain/model/exercise-registry';
import { isPoseView, type NormalizedLandmark } from '../domain/model/pose-config';

/* ------------------------- protokol pesan ------------------------- */

export interface InitMessage {
  type: 'INIT';
  wasmPath: string;
  modelPath: string;
}

export interface SetExerciseMessage {
  type: 'SET_EXERCISE';
  exerciseId: string;
  /** 'SIDE' (default) atau 'FRONT' (bila olahraga punya varian depan). */
  view?: string;
}

export interface DetectMessage {
  type: 'DETECT';
  frame: ImageBitmap;
  timestampMs: number;
}

export interface ResetMessage {
  type: 'RESET';
}

export type InMessage = InitMessage | SetExerciseMessage | DetectMessage | ResetMessage;

/** Landmark serial (plain object, aman di structured clone). */
export interface SerializableLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface WorkerResult extends RepResult {
  /** 33 landmark ternormalisasi, atau null bila tak terdeteksi. */
  landmarks: SerializableLandmark[] | null;
  /** Sisi tubuh yang dipakai AUTO-side selection ('LEFT' | 'RIGHT'). */
  trackedSide: 'LEFT' | 'RIGHT';
}

export type OutMessage =
  | { type: 'READY' }
  | { type: 'ERROR'; message: string }
  | { type: 'PROGRESS'; message: string }
  | { type: 'EXERCISE_SET'; exerciseId: string; displayName: string }
  | { type: 'RESULT'; result: WorkerResult }
  | { type: 'BUSY' }
  | { type: 'RESET_DONE' };

/* ------------------------------ worker ------------------------------ */

let landmarker: PoseLandmarker | null = null;
let engine: RepCounterEngine | HoldEngine | null = null;
let busy = false;

const scope = self as unknown as {
  postMessage(message: OutMessage, transfer?: Transferable[]): void;
};

function post(message: OutMessage, transfer?: Transferable[]): void {
  scope.postMessage(message, transfer ?? []);
}

function fail(message: string): void {
  post({ type: 'ERROR', message });
}

function progress(message: string): void {
  post({ type: 'PROGRESS', message });
}

/**
 * Pre-flight: laporkan kondisi runtime + keterjangkauan file WASM SEBELUM
 * memanggil forVisionTasks. Kalau init gagal, status ini yang menunjukkan
 * di titik mana tepatnya (URL salah? header kurang? API tak tersedia?).
 */
async function preflight(wasmPath: string, modelPath: string): Promise<void> {
  const selfScope = self as unknown as Record<string, unknown>;
  progress(
    `env: isolated=${String((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated)}` +
      ` SAB=${typeof SharedArrayBuffer} importScripts=${typeof (selfScope['importScripts'] as unknown)}` +
      ` cores=${String((self as unknown as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency)}`,
  );

  for (const url of [`${wasmPath}/vision_wasm_internal.js`, modelPath]) {
    try {
      const res = await fetch(url, { method: 'GET' });
      const type = res.headers.get('content-type') ?? '?';
      const len = res.headers.get('content-length') ?? '?';
      let sniff = '';
      if (res.ok) {
        const ab: ArrayBuffer = await res.arrayBuffer();
        const head = new Uint8Array(ab.slice(0, 16));
        const parts: string[] = [];
        head.forEach((byte) => parts.push(byte.toString(16).padStart(2, '0')));
        sniff = parts.join('');
      }
      progress(`fetch ${url}: HTTP ${res.status} type=${type} len=${len} head=${sniff}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      throw new Error(`Pre-flight gagal untuk ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/**
 * Pastikan `self.ModuleFactory` terisi SEBELUM bundle tasks-vision memeriksanya.
 *
 * Latar belakang (terbukti dari bedah file 0.10.35 & 1.1.0): loader
 * `vision_wasm_internal.js` berformat UMD tanpa assignment `self.X = ...`.
 * Bundle memuatnya via `importScripts()` dan berharap variabel top-level
 * `var ModuleFactory` menempel di global. Bila `importScripts` melempar
 * TypeError (atau perilakunya berbeda di module worker), bundle jatuh ke
 * dynamic `import()` yang mengeksekusi file sebagai MODUL — `var` di sana
 * tidak menempel ke global — lalu gagal dengan "ModuleFactory not set".
 *
 * Fungsi ini: (1) mencoba `importScripts` secara eksplisit sambil melaporkan
 * hasil pastinya, (2) bila factory tetap kosong, lakukan shim UMD manual
 * (fetch + evaluasi dengan objek `module`/`exports` buatan) lalu tempelkan
 * hasilnya ke `self.ModuleFactory` secara eksplisit.
 */
async function ensureModuleFactory(wasmPath: string): Promise<void> {
  const scope = self as unknown as Record<string, unknown>;
  const loaderUrl = `${wasmPath}/vision_wasm_internal.js`;

  // Langkah 1: importScripts eksplisit + diagnosis.
  if (typeof (scope['importScripts'] as unknown) === 'function') {
    try {
      (scope['importScripts'] as (...urls: string[]) => void)(loaderUrl);
      progress(
        `importScripts OK, ModuleFactory=${typeof scope['ModuleFactory']}`,
      );
    } catch (err) {
      progress(
        `importScripts GAGAL (${err instanceof Error ? err.name : typeof err}: ` +
          `${err instanceof Error ? err.message : String(err)}) — lanjut ke shim UMD.`,
      );
    }
  } else {
    progress('importScripts tidak tersedia di worker ini — lanjut ke shim UMD.');
  }

  if (typeof scope['ModuleFactory'] === 'function') return;

  // Langkah 2: shim UMD manual.
  progress('shim UMD: fetch + evaluasi loader dengan module/exports buatan...');
  const src = await (await fetch(loaderUrl)).text();
  const moduleShim: { exports: unknown } = { exports: {} };
  // Parameter bernama module/exports/define/self membayangi global sehingga
  // cabang UMD `typeof exports === 'object' && typeof module === 'object'`
  // terpenuhi dan factory ditangkap — tanpa eval global / tanpa CSP baru
  // (halaman tidak memasang CSP, jadi Function constructor diizinkan).
  const runner = new Function('module', 'exports', 'define', src) as (
    module: unknown,
    exports: unknown,
    define: unknown,
  ) => void;
  runner(moduleShim, moduleShim.exports, undefined);
  const factory = (moduleShim.exports as Record<string, unknown>)['default'] ?? moduleShim.exports;
  if (typeof factory !== 'function') {
    throw new Error('Shim UMD gagal: factory tidak ditemukan di module.exports.');
  }
  scope['ModuleFactory'] = factory;
  progress('shim UMD OK: self.ModuleFactory terpasang manual.');
}

async function handleInit(msg: InitMessage): Promise<void> {
  try {
    progress('pre-flight: cek environment + file WASM...');
    await preflight(msg.wasmPath, msg.modelPath);
    progress('pre-flight OK — memuat runtime WASM...');
    await ensureModuleFactory(msg.wasmPath);
    const vision = await FilesetResolver.forVisionTasks(msg.wasmPath);
    progress('runtime WASM OK — memuat model pose...');
    landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: msg.modelPath,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    post({ type: 'READY' });
  } catch (err) {
    fail(
      `Gagal inisialisasi PoseLandmarker: ${err instanceof Error ? err.message : String(err)}` +
        (err instanceof Error && err.stack ? ` | stack: ${err.stack.split('\n').slice(0, 3).join(' / ')}` : ''),
    );
  }
}

function handleSetExercise(exerciseIdRaw: string, viewRaw?: string): void {
  if (!isExerciseId(exerciseIdRaw)) {
    fail(`exerciseId tidak dikenal: ${exerciseIdRaw}`);
    return;
  }
  const exerciseId: ExerciseId = exerciseIdRaw;
  // View tidak dikenal -> aman fallback ke SIDE (registry juga fallback).
  const view = isPoseView(viewRaw) ? viewRaw : 'SIDE';
  const config = resolveExerciseConfig(exerciseId, view);
  const def = getExercise(exerciseId);
  engine = def?.countType === 'duration' ? new HoldEngine(config) : new RepCounterEngine(config);
  // JANGAN reset landmarker (mahal); cukup ganti engine penghitung.
  post({
    type: 'EXERCISE_SET',
    exerciseId,
    displayName: def?.name ?? exerciseId,
  });
}

function toSerializable(input: readonly { x: number; y: number; z?: number; visibility?: number }[]): SerializableLandmark[] {
  return input.map((p) => ({
    x: p.x,
    y: p.y,
    z: typeof p.z === 'number' ? p.z : 0,
    visibility: typeof p.visibility === 'number' ? p.visibility : 1,
  }));
}

function handleDetect(frame: ImageBitmap, timestampMs: number): void {
  if (!landmarker || !engine) {
    frame.close();
    fail('Worker belum di-INIT / SET_EXERCISE.');
    return;
  }
  if (busy) {
    // Frame dilewati dengan sengaja — lebih baik drop daripada antrean
    // menumpuk dan hasil terlambat detik-an dari kenyataan.
    frame.close();
    post({ type: 'BUSY' });
    return;
  }
  busy = true;
  try {
    const mpResult = landmarker.detectForVideo(frame, timestampMs);
    const raw = mpResult.landmarks?.[0] ?? null;
    const landmarks: SerializableLandmark[] | null = raw ? toSerializable(raw) : null;

    let rep: RepResult;
    if (landmarks) {
      rep = engine.processLandmarks(landmarks as NormalizedLandmark[]);
    } else {
      // Tidak ada tubuh terdeteksi: perlakukan sebagai frame invalid
      // (engine men-destabilkan debounce, tidak menambah rep).
      rep = engine.processLandmarks([]);
    }

    post({
      type: 'RESULT',
      result: {
        ...rep,
        landmarks,
        trackedSide: engine.trackedSide ?? 'LEFT',
      },
    });
  } catch (err) {
    fail(`detectForVideo gagal: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    frame.close();
    busy = false;
  }
}

self.addEventListener('message', (event: MessageEvent<InMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  switch (msg.type) {
    case 'INIT':
      void handleInit(msg);
      break;
    case 'SET_EXERCISE':
      handleSetExercise(msg.exerciseId, msg.view);
      break;
    case 'DETECT':
      handleDetect(msg.frame, msg.timestampMs);
      break;
    case 'RESET':
      engine?.resetForNewSet();
      post({ type: 'RESET_DONE' });
      break;
    default:
      fail(`Pesan worker tidak dikenal: ${(msg as { type?: unknown }).type}`);
      break;
  }
});
