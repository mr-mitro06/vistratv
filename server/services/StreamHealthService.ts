import fs from 'node:fs/promises';
import path from 'node:path';
import type { Channel, StreamOption } from '../types.ts';
import { assertSafePublicHost, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

export type HealthState = 'alive' | 'dead' | 'unknown';

export interface StreamHealthRecord {
  status: HealthState;
  latencyMs: number;
  checkedAt: number;
  httpStatus?: number;
}

const ALIVE_TTL_MS = 12 * 60 * 60 * 1000;
const DEAD_TTL_MS = 3 * 60 * 60 * 1000;

export class StreamHealthService {
  private readonly filePath: string;
  private records = new Map<string, StreamHealthRecord>();
  private saveTimer: NodeJS.Timeout | null = null;
  private batchRunning = false;

  constructor(baseDir: string = path.resolve(process.cwd(), 'data')) {
    this.filePath = path.join(baseDir, 'stream-health.json');
  }

  async init(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, StreamHealthRecord>;
      for (const [url, rec] of Object.entries(parsed)) {
        if (rec && (rec.status === 'alive' || rec.status === 'dead')) {
          this.records.set(url, rec);
        }
      }
    } catch {
      // Fresh cache
    }
  }

  getRecord(url: string): StreamHealthRecord | undefined {
    const rec = this.records.get(url);
    if (!rec) return undefined;
    const ttl = rec.status === 'alive' ? ALIVE_TTL_MS : DEAD_TTL_MS;
    if (Date.now() - rec.checkedAt > ttl) return undefined;
    return rec;
  }

  getChannelHealth(channel: Channel): HealthState {
    const urls = channel.streams?.length ? channel.streams.map((s) => s.url) : [channel.streamUrl];
    let sawDead = false;
    for (const u of urls) {
      const rec = this.getRecord(u);
      if (rec?.status === 'alive') return 'alive';
      if (rec?.status === 'dead') sawDead = true;
    }
    return sawDead ? 'dead' : 'unknown';
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(async () => {
      this.saveTimer = null;
      try {
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        const obj = Object.fromEntries(this.records.entries());
        await fs.writeFile(this.filePath, JSON.stringify(obj), 'utf8');
      } catch {
        // Ignore disk write issues
      }
    }, 2500);
    this.saveTimer.unref();
  }

  async checkStreamUrl(url: string, timeoutMs = 2800): Promise<StreamHealthRecord> {
    const cached = this.getRecord(url);
    if (cached) return cached;

    const parsed = parseSafePublicHttpUrl(url);
    if (!parsed) {
      const rec: StreamHealthRecord = { status: 'dead', latencyMs: 9999, checkedAt: Date.now() };
      this.records.set(url, rec);
      this.scheduleSave();
      return rec;
    }

    const start = Date.now();
    try {
      await assertSafePublicHost(parsed);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(parsed.toString(), {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'VistraTV/1.0',
            Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*'
          }
        });
        const latencyMs = Math.max(1, Date.now() - start);
        await res.body?.cancel().catch(() => undefined);

        // Treat 2xx/3xx/405/403 (some CDNs reject generic UA HEAD/GET but work in browser) carefully:
        // Explicitly dead: 404, 410, 5xx
        const isExplicitlyDead = res.status === 404 || res.status === 410 || res.status >= 500;
        const rec: StreamHealthRecord = {
          status: res.ok ? 'alive' : isExplicitlyDead ? 'dead' : 'unknown',
          latencyMs,
          checkedAt: Date.now(),
          httpStatus: res.status
        };
        if (rec.status !== 'unknown') {
          this.records.set(url, rec);
          this.scheduleSave();
        }
        return rec;
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isTimeout = msg.includes('abort') || msg.includes('Timeout');
      const rec: StreamHealthRecord = {
        status: isTimeout ? 'unknown' : 'dead',
        latencyMs: Math.max(timeoutMs, Date.now() - start),
        checkedAt: Date.now()
      };
      if (rec.status === 'dead') {
        this.records.set(url, rec);
        this.scheduleSave();
      }
      return rec;
    }
  }

  /**
   * Verifies a batch of priority channels in the background so dead links are filtered out automatically.
   */
  async verifyPriorityChannels(channels: Channel[], limit = 260): Promise<void> {
    if (this.batchRunning) return;
    this.batchRunning = true;
    try {
      const candidates = channels.slice(0, limit);
      const concurrency = 6;
      for (let i = 0; i < candidates.length; i += concurrency) {
        const slice = candidates.slice(i, i + concurrency);
        await Promise.all(
          slice.map(async (ch) => {
            const streams: StreamOption[] = ch.streams?.length
              ? ch.streams
              : [{ url: ch.streamUrl, labels: [], format: 'hls', requiresHeaders: false }];
            await this.checkStreamUrl(streams[0].url);
          })
        );
      }
    } finally {
      this.batchRunning = false;
    }
  }

  async clear(): Promise<void> {
    this.records.clear();
    await fs.rm(this.filePath, { force: true });
  }
}
