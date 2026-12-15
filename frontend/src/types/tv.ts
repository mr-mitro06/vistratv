export type StreamFormat = 'hls' | 'mp4' | 'other';

export interface StreamOption {
  url: string;
  quality?: string | null;
  labels: string[];
  format: StreamFormat;
  feed?: string | null;
  requiresHeaders: boolean;
}

export interface Channel {
  id: string;
  name: string;
  nativeName?: string;
  altNames?: string[];
  owners?: string[];
  logo: string;
  hasLogo: boolean;
  country: string;
  countryCode: string;
  countryFlag: string;
  language: string;
  languages: string[];
  category: string;
  categories: string[];
  streamUrl: string;
  streams: StreamOption[];
  quality?: string;
  isKerala: boolean;
  isRecentlyAdded: boolean;
  isLive: boolean;
  isFavorite: boolean;
  healthStatus?: 'alive' | 'dead' | 'unknown';
  network?: string | null;
  website?: string | null;
  labels?: string[];
}

export interface CustomApiSource {
  id: string;
  name: string;
  url: string;
  type: 'm3u' | 'json';
  enabled: boolean;
  lastSyncedAt?: number;
  channelCount?: number;
  lastError?: string | null;
}

export interface CountrySummary {
  code: string;
  name: string;
  flag: string;
  count: number;
}

export interface CategorySummary {
  id: string;
  name: string;
  count: number;
  description?: string;
}

export interface HomeFeedResult {
  hero: Channel[];
  sections: {
    popular: Channel[];
    india: Channel[];
    malayalam: Channel[];
    news: Channel[];
    entertainment: Channel[];
    sports: Channel[];
    music: Channel[];
    international: Channel[];
    recentlyAdded: Channel[];
  };
  meta: {
    totalChannels: number;
    indiaCount: number;
    malayalamCount: number;
    updatedAt: number | null;
    stale: boolean;
    source: string;
    lastError: string | null;
  };
}

export interface ChannelQueryResult {
  channels: Channel[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface HealthStatus {
  ok: boolean;
  app: string;
  version: string;
  ready: boolean;
  channelCount: number;
  countryCount: number;
  categoryCount: number;
  updatedAt: number | null;
  stale: boolean;
  isRefreshing: boolean;
  source: string;
  lastError: string | null;
}

export interface RecentWatchItem {
  channel: Channel;
  watchedAt: number;
}

export type ThemeId = 'obsidian' | 'midnight' | 'cinema';
export type StreamMode = 'booster' | 'balanced' | 'low_data';

export interface AppSettings {
  theme: ThemeId;
  defaultCountry: string;
  defaultCategory: string;
  autoplay: boolean;
  defaultVolume: number;
  preferHd: boolean;
  autoFallbackStream: boolean;
  streamTimeoutSec: number;
  boostFavorites: boolean;
  streamMode: StreamMode;
  autoHideHud: boolean;
  autoHideDelayMs: number;
}

export type NavPage =
  | 'home'
  | 'live'
  | 'sports'
  | 'kids'
  | 'categories'
  | 'countries'
  | 'favorites'
  | 'recent'
  | 'search'
  | 'settings';

export interface LiveFilterState {
  country: string;
  category: string;
  kerala: boolean;
  language: string;
  q: string;
  sort: 'recommended' | 'name' | 'country';
}
