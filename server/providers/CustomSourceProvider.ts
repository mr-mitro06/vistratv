import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Channel, StreamFormat } from '../types.ts';
import { assertSafePublicHost, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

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

interface CustomStoreData {
  sources: CustomApiSource[];
  customChannels: Channel[];
}

function detectFormat(url: string): StreamFormat {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.m3u8') || url.toLowerCase().includes('.m3u8')) return 'hls';
  if (clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov')) return 'mp4';
  return 'other';
}

function parseExtInfAttrs(line: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    attrs[match[1].toLowerCase()] = match[2];
  }
  return attrs;
}

export function parseM3UContent(content: string, sourceName: string): Channel[] {
  const lines = content.split(/\r?\n/);
  const channels: Channel[] = [];
  let pendingMeta: {
    name: string;
    logo: string;
    category: string;
    country: string;
    language: string;
    tvgId?: string;
  } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attrs = parseExtInfAttrs(line);
      const commaIdx = line.lastIndexOf(',');
      const title = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      pendingMeta = {
        name: attrs['tvg-name'] || title || 'Custom Channel',
        logo: attrs['tvg-logo'] || '',
        category: attrs['group-title'] || 'General',
        country: attrs['tvg-country'] || 'Custom',
        language: attrs['tvg-language'] || 'International',
        tvgId: attrs['tvg-id'] || undefined
      };
      continue;
    }

    if (line.startsWith('#')) continue;

    const safeStream = parseSafePublicHttpUrl(line);
    if (safeStream) {
      const meta = pendingMeta || {
        name: safeStream.hostname,
        logo: '',
        category: 'General',
        country: 'Custom',
        language: 'International'
      };
      const safeLogo = meta.logo && parseSafePublicHttpUrl(meta.logo) ? meta.logo : '';
      const id =
        meta.tvgId ||
        `custom.${crypto.createHash('sha1').update(`${meta.name}:${safeStream.toString()}`).digest('hex').slice(0, 10)}`;
      const format = detectFormat(safeStream.toString());

      channels.push({
        id,
        name: meta.name,
        logo: safeLogo,
        logoCandidates: safeLogo ? [safeLogo] : [],
        hasLogo: Boolean(safeLogo),
        country: meta.country,
        countryCode: meta.country.length === 2 ? meta.country.toUpperCase() : 'IN',
        countryFlag: '',
        language: meta.language,
        languages: [meta.language],
        category: meta.category,
        categories: [meta.category],
        streamUrl: safeStream.toString(),
        streams: [
          {
            url: safeStream.toString(),
            quality: null,
            labels: [],
            format,
            requiresHeaders: false
          }
        ],
        isKerala: /malayalam|kerala/i.test(`${meta.name} ${meta.language} ${meta.category}`),
        isRecentlyAdded: true,
        isLive: true,
        isFavorite: false,
        network: sourceName
      });
    }
    pendingMeta = null;
  }

  return channels;
}

export function parseJsonFeedContent(raw: unknown, sourceName: string): Channel[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { channels?: unknown[] }).channels)
      ? (raw as { channels: unknown[] }).channels
      : [];

  const channels: Channel[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawUrl = String(obj.streamUrl || obj.url || obj.stream || '').trim();
    const safeStream = parseSafePublicHttpUrl(rawUrl);
    if (!safeStream) continue;

    const name = String(obj.name || obj.title || 'Custom Channel').trim();
    const rawLogo = String(obj.logo || obj.icon || '').trim();
    const safeLogo = rawLogo && parseSafePublicHttpUrl(rawLogo) ? rawLogo : '';
    const country = String(obj.country || 'Custom').trim();
    const countryCode = String(obj.countryCode || (country.length === 2 ? country : 'IN')).toUpperCase();
    const language = String(obj.language || 'International').trim();
    const category = String(obj.category || 'General').trim();
    const id = String(
      obj.id ||
        `custom.${crypto.createHash('sha1').update(`${name}:${safeStream.toString()}`).digest('hex').slice(0, 10)}`
    );

    channels.push({
      id,
      name,
      nativeName: typeof obj.nativeName === 'string' ? obj.nativeName : undefined,
      logo: safeLogo,
      logoCandidates: safeLogo ? [safeLogo] : [],
      hasLogo: Boolean(safeLogo),
      country,
      countryCode,
      countryFlag: '',
      language,
      languages: [language],
      category,
      categories: [category],
      streamUrl: safeStream.toString(),
      streams: [
        {
          url: safeStream.toString(),
          quality: typeof obj.quality === 'string' ? obj.quality : null,
          labels: [],
          format: detectFormat(safeStream.toString()),
          requiresHeaders: false
        }
      ],
      quality: typeof obj.quality === 'string' ? obj.quality : undefined,
      isKerala: /malayalam|kerala/i.test(`${name} ${language} ${category}`),
      isRecentlyAdded: true,
      isLive: true,
      isFavorite: false,
      network: sourceName
    });
  }
  return channels;
}

export class CustomSourceProvider {
  private readonly filePath: string;
  private store: CustomStoreData = { sources: [], customChannels: [] };

  constructor(baseDir: string = path.resolve(process.cwd(), 'data')) {
    this.filePath = path.join(baseDir, 'custom-sources.json');
  }

  async init(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as CustomStoreData;
      if (parsed && Array.isArray(parsed.sources) && Array.isArray(parsed.customChannels)) {
        this.store = parsed;
      }
    } catch {
      // Fresh custom store
    }
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.store, null, 2), 'utf8');
  }

  getSources(): CustomApiSource[] {
    return this.store.sources;
  }

  getManualChannels(): Channel[] {
    return this.store.customChannels;
  }

  async addSource(input: { name: string; url: string; type: 'm3u' | 'json' }): Promise<CustomApiSource> {
    const safe = parseSafePublicHttpUrl(input.url);
    if (!safe) {
      throw new Error('Only valid public http/https URLs are permitted.');
    }
    await assertSafePublicHost(safe);

    const source: CustomApiSource = {
      id: crypto.randomUUID(),
      name: input.name.trim() || safe.hostname,
      url: safe.toString(),
      type: input.type,
      enabled: true
    };
    this.store.sources.push(source);
    await this.save();
    return source;
  }

  async removeSource(id: string): Promise<void> {
    this.store.sources = this.store.sources.filter((s) => s.id !== id);
    await this.save();
  }

  async addManualChannel(channel: Channel): Promise<Channel> {
    this.store.customChannels.unshift(channel);
    await this.save();
    return channel;
  }

  async fetchEnabledSourceChannels(): Promise<Channel[]> {
    const all: Channel[] = [...this.store.customChannels];
    for (const src of this.store.sources) {
      if (!src.enabled) continue;
      try {
        const parsedUrl = parseSafePublicHttpUrl(src.url);
        if (!parsedUrl) continue;
        await assertSafePublicHost(parsedUrl);
        const res = await fetch(parsedUrl.toString(), {
          signal: AbortSignal.timeout(15000),
          headers: { 'User-Agent': 'VistraTV/1.0' }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        let imported: Channel[] = [];
        if (src.type === 'm3u') {
          imported = parseM3UContent(await res.text(), src.name);
        } else {
          imported = parseJsonFeedContent(await res.json(), src.name);
        }
        src.lastSyncedAt = Date.now();
        src.channelCount = imported.length;
        src.lastError = null;
        all.push(...imported);
      } catch (err) {
        src.lastError = err instanceof Error ? err.message : 'Sync failed';
      }
    }
    if (this.store.sources.length > 0) {
      await this.save();
    }
    return all;
  }
}
