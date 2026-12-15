import type { Channel, StreamOption } from '../types.ts';
import { assertSafePublicHost, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

export interface ProbedStreamResult {
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  quality?: string | null;
  format: StreamOption['format'];
}

const STREAM_PROBE_TTL_MS = 2 * 60 * 1000;

export class BoosterService {
  private readonly probeCache = new Map<
    string,
    { cachedAt: number; results: ProbedStreamResult[] }
  >();
  private warmingActive = false;

  async probeChannelStreams(channel: Channel): Promise<ProbedStreamResult[]> {
    const cached = this.probeCache.get(channel.id);
    if (cached && Date.now() - cached.cachedAt < STREAM_PROBE_TTL_MS) {
      return cached.results;
    }

    const candidates =
      channel.streams && channel.streams.length > 0
        ? channel.streams
        : [
            {
              url: channel.streamUrl,
              quality: channel.quality || null,
              labels: channel.labels || [],
              format: 'hls' as const,
              requiresHeaders: false
            }
          ];

    const probes = candidates.slice(0, 4).map((stream) => this.probeSingleStream(stream));
    const results = await Promise.all(probes);

    results.sort((a, b) => {
      if (a.ok !== b.ok) return a.ok ? -1 : 1;
      return a.latencyMs - b.latencyMs;
    });

    this.probeCache.set(channel.id, { cachedAt: Date.now(), results });
    if (this.probeCache.size > 400) {
      const oldest = this.probeCache.keys().next().value;
      if (oldest) this.probeCache.delete(oldest);
    }

    return results;
  }

  private async probeSingleStream(stream: StreamOption): Promise<ProbedStreamResult> {
    const start = Date.now();
    const parsed = parseSafePublicHttpUrl(stream.url);
    if (!parsed) {
      return {
        url: stream.url,
        ok: false,
        status: 0,
        latencyMs: 9999,
        quality: stream.quality,
        format: stream.format
      };
    }

    try {
      await assertSafePublicHost(parsed);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2400);

      try {
        // Use lightweight GET with instant abort after headers/first chunk to check real edge TTFB without downloading video
        const res = await fetch(parsed.toString(), {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'VistraTV/1.0',
            Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*'
          }
        });
        const latencyMs = Math.max(1, Date.now() - start);
        const ok = res.ok && res.status < 400;
        await res.body?.cancel().catch(() => undefined);
        return {
          url: stream.url,
          ok,
          status: res.status,
          latencyMs,
          quality: stream.quality,
          format: stream.format
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return {
        url: stream.url,
        ok: false,
        status: 0,
        latencyMs: Math.max(2400, Date.now() - start),
        quality: stream.quality,
        format: stream.format
      };
    }
  }

  /**
   * Background pre-warmer for top catalog logos & regional flags to eliminate first-paint flicker.
   */
  async warmAssets(
    channelIds: string[],
    countryCodes: string[],
    fetchLogoFn: (id: string) => Promise<unknown>,
    fetchFlagFn: (code: string) => Promise<unknown>
  ): Promise<void> {
    if (this.warmingActive) return;
    this.warmingActive = true;
    try {
      const uniqueCodes = Array.from(new Set(countryCodes.filter((c) => /^[a-z]{2}$/i.test(c)))).slice(0, 20);
      for (const code of uniqueCodes) {
        await fetchFlagFn(code).catch(() => undefined);
      }

      const batchSize = 4;
      const targets = channelIds.slice(0, 48);
      for (let i = 0; i < targets.length; i += batchSize) {
        const chunk = targets.slice(i, i + batchSize);
        await Promise.all(chunk.map((id) => fetchLogoFn(id).catch(() => undefined)));
      }
    } finally {
      this.warmingActive = false;
    }
  }
}
