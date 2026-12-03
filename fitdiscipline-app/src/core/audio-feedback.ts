/**
 * Audio feedback — PENGGANTI getar/vibration (BLUEPRINT-PWA.md §9, revisi 2).
 *
 * Aturan penting browser: `AudioContext` tidak boleh mulai bersuara sebelum ada
 * interaksi user. Karena itu `resumeAudio()` dipanggil pada interaksi pertama
 * (klik/tap) sebelum workout dimulai.
 *
 * TIDAK memakai navigator.vibrate sama sekali.
 */

/** Spesifikasi nada: frekuensi, durasi, dan volume. */
export interface ToneSpec {
  freqHz: number;
  durationMs: number;
  gain: number;
}

/** Nada konfirmasi satu rep (gain 0.25 agar jelas di ruangan latihan). */
const REP_TONE: ToneSpec = { freqHz: 880, durationMs: 80, gain: 0.25 };
/** Nada berbeda saat target set tercapai. */
const SET_TONE: ToneSpec = { freqHz: 1320, durationMs: 200, gain: 0.2 };
/** Nada saat sesi selesai. */
const DONE_TONE: ToneSpec = { freqHz: 1760, durationMs: 320, gain: 0.22 };
/** Nada peringatan saat form rusak pada olahraga durasi (rendah, jelas). */
const FORM_WARNING_TONE: ToneSpec = { freqHz: 220, durationMs: 220, gain: 0.25 };

let ctx: AudioContext | null = null;
let unlocked = false;
let muted = false;
let volume = 1;

/** Chromium prefixed masih ada di sebagian browser lawas. */
function createContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

/** Status jujur AudioContext untuk indikator UI (HUD workout, diagnostik Home). */
export type AudioState = 'running' | 'suspended' | 'unavailable';

export function getAudioState(): AudioState {
  const context = ctx ?? createContext();
  if (!context) return 'unavailable';
  return context.state === 'running' ? 'running' : 'suspended';
}

/**
 * Aktifkan audio. Panggil dari event handler user (klik/tap) agar
 * kebijakan autoplay browser terpenuhi.
 *
 * Catatan: dialog sistem (mis. izin kamera tepat setelah tap "Mulai")
 * bisa menggugurkan aktivasi gesture, sehingga SATU kali panggil belum
 * tentu cukup — panggil ulang di tiap interaksi berikutnya (tombol Tes
 * Bunyi, tombol workout) sampai state benar-benar 'running'.
 */
export async function resumeAudio(): Promise<boolean> {
  const context = createContext();
  if (!context) {
    unlocked = false;
    return false;
  }
  try {
    if (context.state === 'suspended') {
      await context.resume();
      // Sebagian browser butuh satu tick event loop sebelum state berubah.
      if (context.state === 'suspended') {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    unlocked = context.state === 'running';
    return unlocked;
  } catch {
    unlocked = false;
    return false;
  }
}

export function isAudioReady(): boolean {
  return unlocked && !muted && volume > 0;
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

export function setVolume(value: number): void {
  volume = Math.min(1, Math.max(0, value));
}

export function getVolume(): number {
  return volume;
}

/** Bunyi satu nada pendek. Tidak melempar error bila audio belum di-unlock. */
function playTone(spec: ToneSpec): void {
  if (muted || volume <= 0) return;
  const context = createContext();
  if (!context) return;
  // Context masih suspended (belum ada interaksi user) -> sengaja diam,
  // jangan paksa; pemanggil harus memanggil resumeAudio() lebih dulu.
  if (context.state !== 'running') return;

  try {
    const osc = context.createOscillator();
    const gainNode = context.createGain();

    osc.type = 'sine';
    osc.frequency.value = spec.freqHz;

    const now = context.currentTime;
    const end = now + spec.durationMs / 1000;
    const targetGain = Math.max(0.0001, spec.gain * volume);
    // Fade in/out singkat supaya tidak terdengar seperti "click"/"pop"
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.exponentialRampToValueAtTime(targetGain, now + 0.008);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gainNode);
    gainNode.connect(context.destination);
    osc.start(now);
    osc.stop(end);
  } catch {
    // Audio adalah feedback tambahan; kegagalan tidak boleh menghentikan workout.
  }
}

/** Dipanggil setiap rep yang berhasil dihitung. */
export function playRepSound(): void {
  playTone(REP_TONE);
}

/** Dipanggil saat target set tercapai. */
export function playSetCompleteSound(): void {
  playTone(SET_TONE);
}

/** Dipanggil saat workout selesai. */
export function playWorkoutDoneSound(): void {
  playTone(DONE_TONE);
}

/** Dipanggil saat form rusak pada olahraga berbasis durasi (timer berhenti). */
export function playFormWarningSound(): void {
  playTone(FORM_WARNING_TONE);
}
