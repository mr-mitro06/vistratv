import type {
  CategorySummary,
  Channel,
  ChannelQueryResult,
  CountrySummary,
  CustomApiSource,
  HealthStatus,
  HomeFeedResult
} from '../types/tv';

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
  return `/api/channels/${encodeURIComponent(channel.id)}/logo`;
}

export function getCountryFlagUrl(countryCode: string): string | null {
  if (!/^[a-z]{2}$/i.test(countryCode)) return null;
  return `/api/flags/${countryCode.toLowerCase()}`;
}

export interface ProbedStreamResult {
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  quality?: string | null;
  format: 'hls' | 'mp4' | 'other';
}

export function probeChannelStreams(id: string): Promise<{
  channelId: string;
  rankedStreams: ProbedStreamResult[];
}> {
  return requestJson(`/api/booster/probe/${encodeURIComponent(id)}`);
}

export function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>('/api/health');
}

export function fetchHomeFeed(): Promise<HomeFeedResult> {
  return requestJson<HomeFeedResult>('/api/home');
}

export function fetchFilters(): Promise<{
  countries: CountrySummary[];
  categories: CategorySummary[];
  languages: string[];
  totalChannels: number;
}> {
  return requestJson('/api/channels/filters');
}

export function fetchChannels(params: {
  q?: string;
  country?: string;
  category?: string;
  kerala?: boolean;
  language?: string;
  sort?: 'recommended' | 'name' | 'country';
  page?: number;
  limit?: number | 'all';
}): Promise<ChannelQueryResult> {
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

export function fetchChannelDetails(id: string): Promise<{ channel: Channel; suggestions: Channel[] }> {
  return requestJson(`/api/channels/${encodeURIComponent(id)}`);
}

export function fetchChannelsBatch(ids: string[]): Promise<{ channels: Channel[] }> {
  return requestJson('/api/channels/batch', {
    method: 'POST',
    body: JSON.stringify({ ids })
  });
}

export function refreshCatalog(): Promise<{
  ok: boolean;
  updatedAt: number;
  channelCount: number;
  stale: boolean;
}> {
  return requestJson('/api/channels/refresh', { method: 'POST' });
}

export function clearServerCache(): Promise<{ ok: boolean }> {
  return requestJson('/api/cache/clear', { method: 'POST' });
}

export function fetchCustomSources(): Promise<{
  sources: CustomApiSource[];
  manualChannels: Channel[];
}> {
  return requestJson('/api/sources');
}

export function addCustomSource(input: {
  name: string;
  url: string;
  type: 'm3u' | 'json';
}): Promise<{ ok: boolean; source: CustomApiSource; sources: CustomApiSource[] }> {
  return requestJson('/api/sources', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export function deleteCustomSource(id: string): Promise<{ ok: boolean; sources: CustomApiSource[] }> {
  return requestJson(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function duplicateChannel(
  id: string,
  name?: string,
  streamUrl?: string
): Promise<{ ok: boolean; channel: Channel }> {
  return requestJson(`/api/channels/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    body: JSON.stringify({ name, streamUrl })
  });
}

export function reportStreamHealth(channelId: string, url: string): Promise<{ ok: boolean }> {
  return requestJson('/api/channels/report-health', {
    method: 'POST',
    body: JSON.stringify({ channelId, url })
  });
}

export function fetchRemoteInfo(room: string): Promise<{
  room: string;
  lanIps: string[];
  lanUrls: string[];
  tvConnected: boolean;
  remoteCount: number;
}> {
  return requestJson(`/api/remote/info?room=${encodeURIComponent(room)}`);
}

export function sendRemoteCommand(
  room: string,
  action: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; delivered: number }> {
  return requestJson('/api/remote/command', {
    method: 'POST',
    body: JSON.stringify({ room, action, payload })
  });
}

export function pushTvRemoteState(room: string, state: Record<string, unknown>): Promise<{ ok: boolean }> {
  return requestJson('/api/remote/state', {
    method: 'POST',
    body: JSON.stringify({ room, state })
  });
}
