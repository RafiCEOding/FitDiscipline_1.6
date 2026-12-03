import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadPreferences,
  parseAudioMuted,
  parseAudioVolume,
  parseThemePreference,
  parseWeeklyTarget,
  PREFERENCE_KEYS,
  saveAudioPreferences,
  saveThemePreference,
  saveWeeklyTarget,
} from '../src/core/preferences';
import { resolveTheme } from '../src/core/theme';

class MemoryStorage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

function installStorage(): MemoryStorage {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

beforeEach(() => {
  installStorage();
});

describe('preferences', () => {
  it('memakai default aman saat storage kosong', () => {
    expect(loadPreferences()).toEqual({
      theme: 'system',
      audioMuted: false,
      audioVolume: 1,
      weeklyTarget: 5,
    });
  });

  it('memvalidasi tema dan fallback ke system', () => {
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('sepia')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
  });

  it('membaca mute dan volume dengan clamp 0..1', () => {
    expect(parseAudioMuted('true')).toBe(true);
    expect(parseAudioMuted('false')).toBe(false);
    expect(parseAudioVolume('0.25')).toBe(0.25);
    expect(parseAudioVolume('2')).toBe(1);
    expect(parseAudioVolume('-1')).toBe(0);
    expect(parseAudioVolume('rusak', 0.7)).toBe(0.7);
  });

  it('menyimpan dan memuat ulang preferensi', () => {
    saveThemePreference('dark');
    saveAudioPreferences(true, 0.4);
    saveWeeklyTarget(7);
    expect(loadPreferences()).toEqual({
      theme: 'dark',
      audioMuted: true,
      audioVolume: 0.4,
      weeklyTarget: 7,
    });
    expect(localStorage.getItem(PREFERENCE_KEYS.theme)).toBe('dark');
    expect(localStorage.getItem(PREFERENCE_KEYS.weeklyTarget)).toBe('7');
  });

  it('memvalidasi target mingguan 1..14', () => {
    expect(parseWeeklyTarget('3')).toBe(3);
    expect(parseWeeklyTarget('0')).toBe(1);
    expect(parseWeeklyTarget('99')).toBe(14);
    expect(parseWeeklyTarget('rusak')).toBe(5);
    expect(parseWeeklyTarget(null)).toBe(5);
    saveWeeklyTarget(999);
    expect(loadPreferences().weeklyTarget).toBe(14);
  });

  it('resolveTheme mengikuti preferensi dan tema sistem', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});
