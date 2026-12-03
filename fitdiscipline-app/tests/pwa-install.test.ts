import { describe, expect, it, vi } from 'vitest';
import { PwaInstallManager, type BeforeInstallPromptEvent, type InstallEventTarget, type PwaInstallState } from '../src/core/pwa-install';

class FakeTarget implements InstallEventTarget {
  readonly listeners = new Map<string, EventListener[]>();

  addEventListener(type: string, listener: EventListener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: EventListener): void {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(type, list.filter((item) => item !== listener));
  }

  emit(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function promptEvent(outcome: 'accepted' | 'dismissed' = 'accepted'): Event {
  const event = new Event('beforeinstallprompt');
  const preventDefault = vi.fn();
  Object.assign(event, {
    preventDefault,
    platforms: ['web'],
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
    prompt: vi.fn().mockResolvedValue(undefined),
  } satisfies Partial<BeforeInstallPromptEvent>);
  return event;
}

describe('PwaInstallManager', () => {
  it('menyimpan beforeinstallprompt, mencegah default, dan meminta install', async () => {
    const target = new FakeTarget();
    const states: PwaInstallState[] = [];
    const manager = new PwaInstallManager(target, (state) => states.push(state));
    manager.start();

    const event = promptEvent('accepted') as BeforeInstallPromptEvent;
    target.emit('beforeinstallprompt', event);
    expect(manager.canInstall).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();

    await expect(manager.promptInstall()).resolves.toBe('accepted');
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(manager.canInstall).toBe(false);
    expect(manager.state.installed).toBe(true);
    expect(states.at(-1)).toEqual({ canInstall: false, installed: true });
  });

  it('mengembalikan dismissed tanpa menandai installed', async () => {
    const target = new FakeTarget();
    const manager = new PwaInstallManager(target, () => undefined);
    manager.start();
    target.emit('beforeinstallprompt', promptEvent('dismissed'));

    await expect(manager.promptInstall()).resolves.toBe('dismissed');
    expect(manager.state.installed).toBe(false);
  });

  it('menyembunyikan install saat appinstalled dan unavailable tanpa prompt', async () => {
    const target = new FakeTarget();
    const manager = new PwaInstallManager(target, () => undefined);
    manager.start();
    target.emit('beforeinstallprompt', promptEvent());
    target.emit('appinstalled', new Event('appinstalled'));

    expect(manager.canInstall).toBe(false);
    await expect(manager.promptInstall()).resolves.toBe('unavailable');
  });

  it('stop menghapus listener', () => {
    const target = new FakeTarget();
    const manager = new PwaInstallManager(target, () => undefined);
    manager.start();
    manager.stop();
    target.emit('beforeinstallprompt', promptEvent());
    expect(manager.canInstall).toBe(false);
  });
});
