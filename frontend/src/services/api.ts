import type {
  CategorySummary,
  Channel,
  ChannelQueryResult,
  CountrySummary,
  CustomApiSource,
  HealthStatus,
  HomeFeedResult
} from '../types/tv';
import {
  staticAddCustomSource,
  staticClearCache,
  staticDeleteCustomSource,
  staticDuplicateChannel,
  staticFetchChannelDetails,
  staticFetchChannels,
  staticFetchChannelsBatch,
  staticFetchFilters,
  staticFetchHealth,
  staticFetchHomeFeed,
  staticGetCustomSources,
  staticRefreshCatalog,
  staticReportDeadStream
} from './staticCatalog';

export type ApiErrorKind = 'offline' | 'server_down' | 'upstream_unavailable' | 'unknown';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;

  constructor(message: string, kind: ApiErrorKind, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

let cachedStaticMode: boolean | null =
  import.meta.env.VITE_STATIC_ONLY === '1' ? true : null;
let detectPromise: Promise<boolean> | null = null;

export function isStaticHostMode(): boolean {
  return cachedStaticMode === true;
}

export async function ensureStaticModeDetected(): Promise<boolean> {
  if (cachedStaticMode !== null) return cachedStaticMode;
  if (detectPromise) return detectPromise;

  detectPromise = (async () => {
    try {
      const res = await fetch('/api/health', { signal: AbortSignal.timeout(2500) });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { app?: string };
        if (data?.app === 'VISTRA TV') {
          cachedStaticMode = false;
          return false;
        }
      }
      cachedStaticMode = true;
      return true;
    } catch {
      // On github.io or static HTTPS hosts without /api, fall back gracefully to client-side static catalog
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      if (host.endsWith('github.io') || (typeof navigator !== 'undefined' && navigator.onLine)) {
        cachedStaticMode = true;
        return true;
      }
      return false;
    } finally {
      detectPromise = null;
    }
  })();

  return detectPromise;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && url.includes('refresh')) {
    throw new ApiError('No internet connection available.', 'offline');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {})
      }
    });
  } catch {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError('Internet connection unavailable.', 'offline');
    }
    throw new ApiError('Unable to reach the local VISTRA TV server.', 'server_down');
  }

  if (!response.ok) {
    let message = `Server error (${response.status})`;
    try {
      const data = (await response.json()) as { message?: string; error?: string };
      message = data.message || data.error || message;
    } catch {
      // Ignore parse failure
    }
    const kind: ApiErrorKind = response.status === 503 ? 'upstream_unavailable' : 'server_down';
    throw new ApiError(message, kind, response.status);
  }

  return (await response.json()) as T;
}

export function getChannelLogoUrl(channel: Pick<Channel, 'id' | 'hasLogo' | 'logo'>): string | null {
  if (!channel.hasLogo && !channel.logo) return null;
  if (cachedStaticMode) {
    return channel.logo || null;
  }
  return `/api/channels/${encodeURIComponent(channel.id)}/logo`;
}

export function getCountryFlagUrl(countryCode: string): string | null {
  if (!/^[a-z]{2}$/i.test(countryCode)) return null;
  const clean = countryCode.toLowerCase();
  if (cachedStaticMode) {
    return `https://flagcdn.com/w40/${clean}.png`;
  }
  return `/api/flags/${clean}`;
}

export interface ProbedStreamResult {
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  quality?: string | null;
  format: 'hls' | 'mp4' | 'other';
}

export async function probeChannelStreams(id: string): Promise<{
  channelId: string;
  rankedStreams: ProbedStreamResult[];
}> {
  if (await ensureStaticModeDetected()) {
    const { channel } = await staticFetchChannelDetails(id);
    return {
      channelId: id,
      rankedStreams: channel.streams.map((s) => ({
        url: s.url,
        ok: true,
        status: 200,
        latencyMs: 0,
        quality: s.quality,
        format: s.format
      }))
    };
  }
  return requestJson(`/api/booster/probe/${encodeURIComponent(id)}`);
}

export async function fetchHealth(): Promise<HealthStatus> {
  if (await ensureStaticModeDetected()) {
    return staticFetchHealth();
  }
  return requestJson<HealthStatus>('/api/health');
}

export async function fetchHomeFeed(): Promise<HomeFeedResult> {
  if (await ensureStaticModeDetected()) {
    return staticFetchHomeFeed();
  }
  return requestJson<HomeFeedResult>('/api/home');
}

export async function fetchFilters(): Promise<{
  countries: CountrySummary[];
  categories: CategorySummary[];
  languages: string[];
  totalChannels: number;
}> {
  if (await ensureStaticModeDetected()) {
    return staticFetchFilters();
  }
  return requestJson('/api/channels/filters');
}

export async function fetchChannels(params: {
  q?: string;
  country?: string;
  category?: string;
  kerala?: boolean;
  language?: string;
  sort?: 'recommended' | 'name' | 'country';
  page?: number;
  limit?: number | 'all';
}): Promise<ChannelQueryResult> {
  if (await ensureStaticModeDetected()) {
    return staticFetchChannels(params);
  }
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.country && params.country !== 'all') qs.set('country', params.country);
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.kerala) qs.set('kerala', 'true');
  if (params.language && params.language !== 'all') qs.set('language', params.language);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  return requestJson<ChannelQueryResult>(`/api/channels?${qs.toString()}`);
}

export async function fetchChannelDetails(id: string): Promise<{ channel: Channel; suggestions: Channel[] }> {
  if (await ensureStaticModeDetected()) {
    return staticFetchChannelDetails(id);
  }
  return requestJson(`/api/channels/${encodeURIComponent(id)}`);
}

export async function fetchChannelsBatch(ids: string[]): Promise<{ channels: Channel[] }> {
  if (await ensureStaticModeDetected()) {
    return staticFetchChannelsBatch(ids);
  }
  return requestJson('/api/channels/batch', {
    method: 'POST',
    body: JSON.stringify({ ids })
  });
}

export async function refreshCatalog(): Promise<{
  ok: boolean;
  updatedAt: number;
  channelCount: number;
  stale: boolean;
}> {
  if (await ensureStaticModeDetected()) {
    return staticRefreshCatalog();
  }
  return requestJson('/api/channels/refresh', { method: 'POST' });
}

export async function clearServerCache(): Promise<{ ok: boolean }> {
  if (await ensureStaticModeDetected()) {
    return staticClearCache();
  }
  return requestJson('/api/cache/clear', { method: 'POST' });
}

export async function fetchCustomSources(): Promise<{
  sources: CustomApiSource[];
  manualChannels: Channel[];
}> {
  if (await ensureStaticModeDetected()) {
    return staticGetCustomSources();
  }
  return requestJson('/api/sources');
}

export async function addCustomSource(input: {
  name: string;
  url: string;
  type: 'm3u' | 'json';
}): Promise<{ ok: boolean; source: CustomApiSource; sources: CustomApiSource[] }> {
  if (await ensureStaticModeDetected()) {
    return staticAddCustomSource(input);
  }
  return requestJson('/api/sources', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function deleteCustomSource(id: string): Promise<{ ok: boolean; sources: CustomApiSource[] }> {
  if (await ensureStaticModeDetected()) {
    return staticDeleteCustomSource(id);
  }
  return requestJson(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function duplicateChannel(
  id: string,
  name?: string,
  streamUrl?: string
): Promise<{ ok: boolean; channel: Channel }> {
  if (await ensureStaticModeDetected()) {
    return staticDuplicateChannel(id, name, streamUrl);
  }
  return requestJson(`/api/channels/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    body: JSON.stringify({ name, streamUrl })
  });
}

export async function reportStreamHealth(channelId: string, url: string): Promise<{ ok: boolean }> {
  if (await ensureStaticModeDetected()) {
    return staticReportDeadStream(url);
  }
  return requestJson('/api/channels/report-health', {
    method: 'POST',
    body: JSON.stringify({ channelId, url })
  });
}

export async function fetchRemoteInfo(room: string): Promise<{
  room: string;
  lanIps: string[];
  lanUrls: string[];
  tvConnected: boolean;
  remoteCount: number;
  staticMode?: boolean;
}> {
  if (await ensureStaticModeDetected()) {
    return {
      room,
      lanIps: [],
      lanUrls: [],
      tvConnected: false,
      remoteCount: 0,
      staticMode: true
    };
  }
  return requestJson(`/api/remote/info?room=${encodeURIComponent(room)}`);
}

export async function sendRemoteCommand(
  room: string,
  action: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; delivered: number }> {
  if (await ensureStaticModeDetected()) {
    return { ok: false, delivered: 0 };
  }
  return requestJson('/api/remote/command', {
    method: 'POST',
    body: JSON.stringify({ room, action, payload })
  });
}

export async function pushTvRemoteState(room: string, state: Record<string, unknown>): Promise<{ ok: boolean }> {
  if (await ensureStaticModeDetected()) {
    return { ok: false };
  }
  return requestJson('/api/remote/state', {
    method: 'POST',
    body: JSON.stringify({ room, state })
  });
}
