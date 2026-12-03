export type ThemePreference = 'system' | 'light' | 'dark';

export interface StoredPreferences {
  theme: ThemePreference;
  audioMuted: boolean;
  audioVolume: number;
  weeklyTarget: number;
}

export const PREFERENCE_KEYS = {
  theme: 'fitdiscipline:theme',
  audioMuted: 'fitdiscipline:audio-muted',
  audioVolume: 'fitdiscipline:audio-volume',
  weeklyTarget: 'fitdiscipline:weekly-target',
} as const;

export const DEFAULT_WEEKLY_TARGET = 5;
export const WEEKLY_TARGET_MIN = 1;
export const WEEKLY_TARGET_MAX = 14;

const DEFAULT_PREFERENCES: StoredPreferences = {
  theme: 'system',
  audioMuted: false,
  audioVolume: 1,
  weeklyTarget: DEFAULT_WEEKLY_TARGET,
};

function clampVolume(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function clampWeeklyTarget(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WEEKLY_TARGET;
  return Math.min(WEEKLY_TARGET_MAX, Math.max(WEEKLY_TARGET_MIN, Math.round(value)));
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function parseThemePreference(value: string | null): ThemePreference {
  return isThemePreference(value) ? value : DEFAULT_PREFERENCES.theme;
}

export function parseAudioMuted(value: string | null): boolean {
  return value === 'true';
}

export function parseAudioVolume(value: string | null, fallback = DEFAULT_PREFERENCES.audioVolume): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return clampVolume(parsed);
}

export function parseWeeklyTarget(value: string | null, fallback = DEFAULT_WEEKLY_TARGET): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return clampWeeklyTarget(parsed);
}

function readStored(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Preferensi tetap berjalan di memori meski storage diblokir.
  }
}

export function loadPreferences(): StoredPreferences {
  return {
    theme: parseThemePreference(readStored(PREFERENCE_KEYS.theme)),
    audioMuted: parseAudioMuted(readStored(PREFERENCE_KEYS.audioMuted)),
    audioVolume: parseAudioVolume(readStored(PREFERENCE_KEYS.audioVolume)),
    weeklyTarget: parseWeeklyTarget(readStored(PREFERENCE_KEYS.weeklyTarget)),
  };
}

export function saveThemePreference(theme: ThemePreference): void {
  writeStored(PREFERENCE_KEYS.theme, theme);
}

export function saveAudioPreferences(muted: boolean, volume: number): void {
  writeStored(PREFERENCE_KEYS.audioMuted, muted ? 'true' : 'false');
  writeStored(PREFERENCE_KEYS.audioVolume, String(clampVolume(volume)));
}

export function saveWeeklyTarget(target: number): void {
  writeStored(PREFERENCE_KEYS.weeklyTarget, String(clampWeeklyTarget(target)));
}
