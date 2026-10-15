import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Vitest berjalan di environment node (tanpa Web Audio), jadi AudioContext
 * di-mock. Modul audio-feedback di-import ulang per test agar state
 * module-level (ctx/unlocked/muted) selalu segar.
 */

type CtxState = 'suspended' | 'running';

class MockOscillator {
  type = '';
  frequency = { value: 0 };
  started: unknown[] = [];
  stopped: unknown[] = [];
  connectedTo: unknown[] = [];
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  start(...args: unknown[]): void {
    this.started.push(args);
  }
  stop(...args: unknown[]): void {
    this.stopped.push(args);
  }
}

class MockGainParam {
  calls: { method: string; value: number }[] = [];
  setValueAtTime(value: number): void {
    this.calls.push({ method: 'set', value });
  }
  exponentialRampToValueAtTime(value: number): void {
    this.calls.push({ method: 'ramp', value });
  }
}

class MockGainNode {
  gain = new MockGainParam();
  connectedTo: unknown[] = [];
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
}

class MockAudioContext {
  static instances: MockAudioContext[] = [];
  state: CtxState = 'suspended';
  currentTime = 100;
  destination = {};
  oscillators: MockOscillator[] = [];
  resumeCalls = 0;
  /** Bila true, resume() macet suspended (simulasi autoplay diblokir). */
  static blockResume = false;

  constructor() {
    MockAudioContext.instances.push(this);
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (!MockAudioContext.blockResume) this.state = 'running';
  }

  createOscillator(): MockOscillator {
    const osc = new MockOscillator();
    this.oscillators.push(osc);
    return osc;
  }

  createGain(): MockGainNode {
    return new MockGainNode();
  }
}

async function freshModule(): Promise<typeof import('../src/core/audio-feedback')> {
  vi.resetModules();
  MockAudioContext.instances = [];
  MockAudioContext.blockResume = false;
  (globalThis as unknown as { window: unknown }).window = { AudioContext: MockAudioContext };
  return import('../src/core/audio-feedback');
}

beforeEach(() => {
  vi.resetModules();
  MockAudioContext.instances = [];
  MockAudioContext.blockResume = false;
});

describe('audio-feedback (mock AudioContext)', () => {
  it('diam saat muted: tidak ada oscillator yang dibuat', async () => {
    const mod = await freshModule();
    mod.setMuted(true);
    mod.playRepSound();
    // Muted return sebelum context dibuat: nol instance, nol node.
    expect(MockAudioContext.instances).toHaveLength(0);
  });

  it('diam saat context suspended (belum unlock), tanpa melempar error', async () => {
    const mod = await freshModule();
    expect(() => mod.playRepSound()).not.toThrow();
    expect(MockAudioContext.instances[0]!.oscillators).toHaveLength(0);
    expect(mod.getAudioState()).toBe('suspended');
  });

  it('resumeAudio mengubah suspended -> running', async () => {
    const mod = await freshModule();
    expect(mod.getAudioState()).toBe('suspended');
    const ok = await mod.resumeAudio();
    expect(ok).toBe(true);
    expect(mod.getAudioState()).toBe('running');
  });

  it('resumeAudio jujur gagal bila browser memblokir (tetap suspended)', async () => {
    const mod = await freshModule();
    MockAudioContext.blockResume = true;
    const ok = await mod.resumeAudio();
    expect(ok).toBe(false);
    expect(mod.getAudioState()).toBe('suspended');
  });

  it('nada rep: osc 880Hz terhubung osc -> gain -> destination, lalu start/stop', async () => {
    const mod = await freshModule();
    await mod.resumeAudio();
    mod.playRepSound();

    const ctx = MockAudioContext.instances[0]!;
    expect(ctx.oscillators).toHaveLength(1);
    const osc = ctx.oscillators[0]!;
    expect(osc.type).toBe('sine');
    expect(osc.frequency.value).toBe(880);
    expect(osc.started).toHaveLength(1);
    expect(osc.stopped).toHaveLength(1);
    // osc -> gain -> destination (2 hop koneksi tercatat di osc).
    expect(osc.connectedTo).toHaveLength(1);
  });

  it('tanpa AudioContext: unavailable, semua panggilan aman', async () => {
    vi.resetModules();
    (globalThis as unknown as { window: unknown }).window = {};
    const mod = await import('../src/core/audio-feedback');
    expect(await mod.resumeAudio()).toBe(false);
    expect(mod.getAudioState()).toBe('unavailable');
    expect(() => mod.playRepSound()).not.toThrow();
    expect(() => mod.playSetCompleteSound()).not.toThrow();
    expect(() => mod.playWorkoutDoneSound()).not.toThrow();
  });
});
