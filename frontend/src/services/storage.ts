import type { AppSettings, Channel, RecentWatchItem } from '../types/tv';

const FAVORITES_KEY = 'vistra_favorites_v1';
const HISTORY_KEY = 'vistra_history_v1';
const SETTINGS_KEY = 'vistra_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'obsidian',
  defaultCountry: 'all',
  defaultCategory: 'all',
  autoplay: true,
  defaultVolume: 0.85,
  preferHd: true,
  autoFallbackStream: true,
  streamTimeoutSec: 60,
  boostFavorites: true,
  streamMode: 'booster',
  autoHideHud: true,
  autoHideDelayMs: 2500
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadFavorites(): Channel[] {
  const list = safeReadJson<Channel[]>(FAVORITES_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveFavorites(favorites: Channel[]): void {
  safeWriteJson(FAVORITES_KEY, favorites);
}

export function loadHistory(): RecentWatchItem[] {
  const list = safeReadJson<RecentWatchItem[]>(HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveHistory(items: RecentWatchItem[]): void {
  safeWriteJson(HISTORY_KEY, items.slice(0, 60));
}

export function loadSettings(): AppSettings {
  const stored = safeReadJson<Partial<AppSettings>>(SETTINGS_KEY, {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    defaultVolume:
      typeof stored.defaultVolume === 'number'
        ? Math.min(1, Math.max(0, stored.defaultVolume))
        : DEFAULT_SETTINGS.defaultVolume,
    streamTimeoutSec:
      typeof stored.streamTimeoutSec === 'number'
        ? Math.min(180, Math.max(15, stored.streamTimeoutSec))
        : DEFAULT_SETTINGS.streamTimeoutSec
  };
}

export function saveSettings(settings: AppSettings): void {
  safeWriteJson(SETTINGS_KEY, settings);
}

export function clearClientMediaStorage(): void {
  try {
    window.localStorage.removeItem(FAVORITES_KEY);
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}
