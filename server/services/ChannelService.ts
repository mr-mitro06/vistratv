import crypto from 'node:crypto';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { CustomSourceProvider } from '../providers/CustomSourceProvider.ts';
import { findTvLogoCandidates } from '../providers/TVLogosProvider.ts';
import type {
  CatalogProvider,
  CatalogSnapshot,
  CategorySummary,
  Channel,
  CountrySummary
} from '../types.ts';
import { fetchSafePublicImage, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';
import { BoosterService, type ProbedStreamResult } from './BoosterService.ts';
import { CacheService } from './CacheService.ts';
import { StreamHealthService } from './StreamHealthService.ts';

export interface ChannelQueryParams {
  q?: string;
  country?: string;
  category?: string;
  kerala?: boolean;
  language?: string;
  verifiedOnly?: boolean;
  hideDead?: boolean;
  sort?: 'recommended' | 'name' | 'country';
  page?: number;
  limit?: number;
}

export interface ChannelQueryResult {
  channels: Channel[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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

const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const CURRENT_CACHE_VERSION = 3;

export class ChannelService {
  private readonly provider: CatalogProvider;
  private readonly cache: CacheService;
  private readonly booster: BoosterService;
  readonly streamHealth: StreamHealthService;
  readonly customSources: CustomSourceProvider;

  private snapshot: CatalogSnapshot | null = null;
  private channelMap = new Map<string, Channel>();
  private refreshPromise: Promise<CatalogSnapshot> | null = null;
  private lastError: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private homeFeedGzipCache: Buffer | null = null;
  private allChannelsGzipCache: Buffer | null = null;

  constructor(
    provider: CatalogProvider,
    cache: CacheService = new CacheService(),
    booster: BoosterService = new BoosterService(),
    streamHealth: StreamHealthService = new StreamHealthService(),
    customSources: CustomSourceProvider = new CustomSourceProvider()
  ) {
    this.provider = provider;
    this.cache = cache;
    this.booster = booster;
    this.streamHealth = streamHealth;
    this.customSources = customSources;
  }

  async init(): Promise<void> {
    await Promise.all([this.streamHealth.init(), this.customSources.init()]);
    const cached = await this.cache.readCatalog();
    if (cached && cached.channels.length > 0) {
      await this.applySnapshotWithCustomSources(cached);
      const age = Date.now() - cached.updatedAt;
      if (age > REFRESH_INTERVAL_MS || (cached.cacheVersion || 1) < CURRENT_CACHE_VERSION) {
        void this.refreshCatalog().catch(() => undefined);
      } else {
        this.scheduleBackgroundWarming();
      }
    } else {
      void this.refreshCatalog().catch(() => undefined);
    }

    this.timer = setInterval(() => {
      void this.refreshCatalog().catch(() => undefined);
    }, REFRESH_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async mergeCustomChannels(baseSnapshot: CatalogSnapshot): Promise<CatalogSnapshot> {
    const customChannels = await this.customSources.fetchEnabledSourceChannels();
    if (customChannels.length === 0) return baseSnapshot;

    const merged = baseSnapshot.channels.map((ch) => ({
      ...ch,
      streams: [...ch.streams]
    }));
    const byKey = new Map<string, Channel>();
    for (const ch of merged) {
      byKey.set(`${ch.name.toLowerCase()}::${ch.countryCode}`, ch);
    }

    for (const custom of customChannels) {
      const key = `${custom.name.toLowerCase()}::${custom.countryCode}`;
      const existing = byKey.get(key);
      if (existing && !custom.id.startsWith('clone.')) {
        // Deduplicate: merge stream URLs onto existing channel
        const seenUrls = new Set(existing.streams.map((s) => s.url));
        for (const s of custom.streams) {
          if (!seenUrls.has(s.url)) {
            existing.streams.unshift(s);
            seenUrls.add(s.url);
          }
        }
        existing.streamUrl = existing.streams[0]?.url || existing.streamUrl;
      } else {
        merged.unshift(custom);
        byKey.set(key, custom);
      }
    }

    return {
      ...baseSnapshot,
      channels: merged
    };
  }

  private async applySnapshotWithCustomSources(baseSnapshot: CatalogSnapshot): Promise<CatalogSnapshot> {
    const merged = await this.mergeCustomChannels(baseSnapshot);
    for (const ch of merged.channels) {
      if (!ch.hasLogo || !ch.logoCandidates?.length) {
        const extra = findTvLogoCandidates(ch);
        if (extra.length > 0) {
          ch.logoCandidates = [...(ch.logoCandidates || []), ...extra].filter(
            (u, idx, arr) => arr.indexOf(u) === idx
          );
          if (!ch.logo) ch.logo = ch.logoCandidates[0];
          ch.hasLogo = true;
        }
      }
    }
    this.snapshot = merged;
    this.channelMap = new Map(merged.channels.map((ch) => [ch.id, ch]));
    this.invalidateResponseCaches();
    return merged;
  }

  invalidateResponseCaches(): void {
    this.homeFeedGzipCache = null;
    this.allChannelsGzipCache = null;
  }

  private scheduleBackgroundWarming(): void {
    if (!this.snapshot) return;
    const channels = this.snapshot.channels;
    const priorityChannels = [
      ...channels.filter((c) => c.isKerala),
      ...channels.filter((c) => c.countryCode === 'IN' && !c.isKerala).slice(0, 120),
      ...channels.filter((c) => c.categories.includes('Sports')).slice(0, 60),
      ...channels
        .filter((c) => c.categories.includes('Kids') || c.categories.includes('Animation'))
        .slice(0, 60),
      ...channels.slice(0, 80)
    ];

    const seen = new Set<string>();
    const dedupedPriority: Channel[] = [];
    for (const ch of priorityChannels) {
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        dedupedPriority.push(ch);
      }
    }

    // Warm priority logos + flags
    const logoIds = dedupedPriority.filter((c) => c.hasLogo).slice(0, 48).map((c) => c.id);
    const codes = ['IN', 'US', 'GB', 'AE', 'CA', 'AU', 'DE', 'FR', 'JP', 'SG'];
    void this.booster
      .warmAssets(
        logoIds,
        codes,
        (id) => this.getLogo(id),
        (code) => this.getFlag(code)
      )
      .catch(() => undefined);

    // Incrementally verify stream health in background so dead links filter out automatically
    void this.streamHealth
      .verifyPriorityChannels(dedupedPriority, 260)
      .then(() => {
        this.invalidateResponseCaches();
      })
      .catch(() => undefined);
  }

  async refreshCatalog(force = false): Promise<CatalogSnapshot> {
    if (this.refreshPromise && !force) {
      return this.refreshPromise;
    }
    if (this.refreshPromise && force) {
      return this.refreshPromise;
    }

    const previousIds = new Set(this.channelMap.keys());
    this.refreshPromise = (async () => {
      try {
        const fresh = await this.provider.fetchCatalog(previousIds);
        this.lastError = null;
        await this.cache.writeCatalog(fresh);
        const applied = await this.applySnapshotWithCustomSources(fresh);
        this.scheduleBackgroundWarming();
        return applied;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach channel directory';
        this.lastError = message;
        if (this.snapshot) {
          this.snapshot = { ...this.snapshot, stale: true };
          this.invalidateResponseCaches();
          return this.snapshot;
        }
        throw err;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  async reloadCustomSources(): Promise<void> {
    const cached = await this.cache.readCatalog();
    if (cached && cached.channels.length > 0) {
      await this.applySnapshotWithCustomSources(cached);
    } else {
      await this.refreshCatalog(true);
    }
  }

  async duplicateChannel(id: string, customName?: string, customStreamUrl?: string): Promise<Channel | null> {
    await this.ensureLoaded();
    const original = this.channelMap.get(id);
    if (!original) return null;

    let streams = [...original.streams];
    if (customStreamUrl) {
      const safe = parseSafePublicHttpUrl(customStreamUrl);
      if (!safe) throw new Error('Invalid custom stream URL');
      streams = [
        {
          url: safe.toString(),
          quality: original.quality || null,
          labels: ['Custom'],
          format: safe.toString().toLowerCase().includes('.m3u8') ? 'hls' : 'other',
          requiresHeaders: false
        },
        ...streams
      ];
    }

    const clone: Channel = {
      ...original,
      id: `clone.${original.id}.${crypto.randomBytes(3).toString('hex')}`,
      name: customName?.trim() || `${original.name} (Copy)`,
      streamUrl: streams[0]?.url || original.streamUrl,
      streams,
      isRecentlyAdded: true
    };
    await this.customSources.addManualChannel(clone);
    await this.reloadCustomSources();
    return clone;
  }

  async ensureLoaded(): Promise<CatalogSnapshot> {
    if (this.snapshot) return this.snapshot;
    return this.refreshCatalog();
  }

  getStatus() {
    return {
      ready: Boolean(this.snapshot),
      channelCount: this.snapshot?.channels.length || 0,
      countryCount: this.snapshot?.countries.length || 0,
      categoryCount: this.snapshot?.categories.length || 0,
      updatedAt: this.snapshot?.updatedAt || null,
      stale: this.snapshot?.stale || false,
      isRefreshing: Boolean(this.refreshPromise),
      source: this.snapshot?.source || this.provider.name,
      lastError: this.lastError
    };
  }

  getChannelById(id: string): Channel | undefined {
    const ch = this.channelMap.get(id);
    if (!ch) return undefined;
    return { ...ch, healthStatus: this.streamHealth.getChannelHealth(ch) };
  }

  getChannelsByIds(ids: string[]): Channel[] {
    const result: Channel[] = [];
    for (const id of ids) {
      const ch = this.getChannelById(id);
      if (ch) result.push(ch);
    }
    return result;
  }

  getSuggestionsForChannel(channel: Channel, limit = 8): Channel[] {
    if (!this.snapshot) return [];
    const sameCategoryCountry: Channel[] = [];
    const sameCategory: Channel[] = [];
    for (const ch of this.snapshot.channels) {
      if (ch.id === channel.id) continue;
      if (this.streamHealth.getChannelHealth(ch) === 'dead') continue;
      const matchesCat = ch.categories.some((c) => channel.categories.includes(c));
      if (matchesCat && ch.countryCode === channel.countryCode) {
        sameCategoryCountry.push(ch);
      } else if (matchesCat || ch.countryCode === channel.countryCode) {
        sameCategory.push(ch);
      }
      if (sameCategoryCountry.length >= limit) break;
    }
    return [...sameCategoryCountry, ...sameCategory].slice(0, limit);
  }

  async getFilters(): Promise<{
    countries: CountrySummary[];
    categories: CategorySummary[];
    languages: string[];
    totalChannels: number;
  }> {
    const snap = await this.ensureLoaded();
    return {
      countries: snap.countries,
      categories: snap.categories,
      languages: snap.languages,
      totalChannels: snap.channels.length
    };
  }

  async queryChannels(params: ChannelQueryParams): Promise<ChannelQueryResult> {
    const snap = await this.ensureLoaded();
    const hideDead = params.hideDead !== false;
    let list = snap.channels.filter((ch) => {
      const health = this.streamHealth.getChannelHealth(ch);
      if (params.verifiedOnly) return health === 'alive';
      if (hideDead && health === 'dead') return false;
      return true;
    });

    const q = params.q?.trim().toLowerCase();
    const country = params.country?.trim().toLowerCase();
    const category = params.category?.trim().toLowerCase();
    const language = params.language?.trim().toLowerCase();

    if (country && country !== 'all') {
      if (country === 'other') {
        list = list.filter((ch) => !['IN', 'US', 'GB'].includes(ch.countryCode));
      } else {
        list = list.filter(
          (ch) => ch.countryCode.toLowerCase() === country || ch.country.toLowerCase() === country
        );
      }
    }

    if (params.kerala) {
      list = list.filter((ch) => ch.isKerala);
    }

    if (language && language !== 'all') {
      list = list.filter(
        (ch) =>
          ch.language.toLowerCase() === language ||
          ch.languages.some((l) => l.toLowerCase() === language)
      );
    }

    if (category && category !== 'all') {
      list = list.filter(
        (ch) =>
          ch.categories.some((c) => c.toLowerCase() === category) ||
          ch.category.toLowerCase() === category
      );
    }

    if (q) {
      const normalizedQ = q.replace(/\s+/g, ' ');
      const sunAlias = normalizedQ.includes('sun direct') || normalizedQ.includes('sundirect');
      list = list.filter(
        (ch) =>
          ch.name.toLowerCase().includes(normalizedQ) ||
          (ch.nativeName && ch.nativeName.toLowerCase().includes(normalizedQ)) ||
          (ch.altNames && ch.altNames.some((a) => a.toLowerCase().includes(normalizedQ))) ||
          (ch.owners && ch.owners.some((o) => o.toLowerCase().includes(normalizedQ))) ||
          (sunAlias && ch.owners?.some((o) => o.toLowerCase().includes('sun tv'))) ||
          ch.country.toLowerCase().includes(normalizedQ) ||
          ch.category.toLowerCase().includes(normalizedQ) ||
          ch.language.toLowerCase().includes(normalizedQ) ||
          ch.languages.some((l) => l.toLowerCase().includes(normalizedQ)) ||
          (ch.network && ch.network.toLowerCase().includes(normalizedQ))
      );
    }

    if (params.sort === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (params.sort === 'country') {
      list = [...list].sort(
        (a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)
      );
    } else {
      // Promote verified alive streams ahead of unprobed ones in recommended view
      list = [...list].sort((a, b) => {
        const ha = this.streamHealth.getChannelHealth(a) === 'alive' ? 1 : 0;
        const hb = this.streamHealth.getChannelHealth(b) === 'alive' ? 1 : 0;
        return hb - ha;
      });
    }

    const total = list.length;
    const rawLimit = params.limit ?? 200;
    const limit = Math.max(1, Math.min(rawLimit, 15000));
    const page = Math.max(1, params.page ?? 1);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    const slice = list.slice(start, start + limit).map((ch) => ({
      ...ch,
      healthStatus: this.streamHealth.getChannelHealth(ch)
    }));

    return {
      channels: slice,
      total,
      page: safePage,
      limit,
      totalPages
    };
  }

  async getHomeFeed(): Promise<HomeFeedResult> {
    const snap = await this.ensureLoaded();
    const activeChannels = snap.channels
      .filter((ch) => this.streamHealth.getChannelHealth(ch) !== 'dead')
      .map((ch) => ({
        ...ch,
        healthStatus: this.streamHealth.getChannelHealth(ch)
      }))
      .sort((a, b) => (b.healthStatus === 'alive' ? 1 : 0) - (a.healthStatus === 'alive' ? 1 : 0));

    const pickTop = (predicate: (ch: Channel) => boolean, limit = 24): Channel[] => {
      const items: Channel[] = [];
      for (const ch of activeChannels) {
        if (predicate(ch)) {
          items.push(ch);
          if (items.length >= limit) break;
        }
      }
      return items;
    };

    const india = pickTop((ch) => ch.countryCode === 'IN', 24);
    const malayalam = pickTop(
      (ch) => ch.language.toLowerCase() === 'malayalam' || ch.isKerala,
      24
    );
    const news = pickTop((ch) => ch.categories.includes('News'), 24);
    const entertainment = pickTop((ch) => ch.categories.includes('Entertainment'), 24);
    const sports = pickTop((ch) => ch.categories.includes('Sports'), 24);
    const music = pickTop((ch) => ch.categories.includes('Music'), 24);
    const international = pickTop(
      (ch) => ch.countryCode !== 'IN' && ch.hasLogo && ch.streams[0]?.url.startsWith('https://'),
      24
    );
    const popular = pickTop(
      (ch) => ch.hasLogo && ch.streams[0]?.format === 'hls' && ch.streams[0]?.url.startsWith('https://'),
      24
    );
    const recentlyAddedList = pickTop((ch) => ch.isRecentlyAdded && ch.hasLogo, 24);
    const recentlyAdded =
      recentlyAddedList.length >= 6
        ? recentlyAddedList
        : activeChannels.filter((ch) => ch.hasLogo).slice(-24).reverse();

    const heroCandidates: Channel[] = [];
    const seenHero = new Set<string>();
    const addHero = (pool: Channel[], count: number) => {
      for (const ch of pool) {
        if (seenHero.has(ch.id) || !ch.hasLogo) continue;
        seenHero.add(ch.id);
        heroCandidates.push(ch);
        if (--count <= 0) break;
      }
    };
    addHero(
      india.filter((c) => c.categories.includes('News') || c.categories.includes('Entertainment')),
      2
    );
    addHero(malayalam, 2);
    addHero(sports, 2);
    addHero(news, 1);
    addHero(international, 1);

    const indiaCount = activeChannels.filter((ch) => ch.countryCode === 'IN').length;
    const malayalamCount = activeChannels.filter(
      (ch) => ch.language.toLowerCase() === 'malayalam' || ch.isKerala
    ).length;

    return {
      hero: heroCandidates.length > 0 ? heroCandidates : popular.slice(0, 6),
      sections: {
        popular,
        india,
        malayalam,
        news,
        entertainment,
        sports,
        music,
        international,
        recentlyAdded
      },
      meta: {
        totalChannels: activeChannels.length,
        indiaCount,
        malayalamCount,
        updatedAt: snap.updatedAt,
        stale: snap.stale,
        source: snap.source,
        lastError: this.lastError
      }
    };
  }

  async getLogo(channelId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    const channel = this.channelMap.get(channelId);
    if (!channel) return null;

    const tvLogoFallbacks = findTvLogoCandidates(channel);
    const baseCandidates =
      channel.logoCandidates && channel.logoCandidates.length > 0
        ? channel.logoCandidates
        : channel.logo
          ? [channel.logo]
          : [];
    const candidates = [...baseCandidates, ...tvLogoFallbacks].filter(
      (u, idx, arr) => u && arr.indexOf(u) === idx
    );

    const cached = await this.cache.readLogo(channelId);
    if (cached) return cached;

    if (this.cache.isLogoTemporarilyFailed(channelId)) {
      return null;
    }

    for (const candidateUrl of candidates) {
      try {
        const asset = await fetchSafePublicImage(candidateUrl);
        await this.cache.writeLogo(channelId, asset.buffer, asset.contentType);
        return asset;
      } catch {
        // Try next official logo candidate
      }
    }

    if (channel.website) {
      const parsedSite = parseSafePublicHttpUrl(channel.website);
      if (parsedSite) {
        try {
          const iconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsedSite.hostname)}&sz=128`;
          const asset = await fetchSafePublicImage(iconUrl, 4500);
          if (asset.buffer.byteLength > 800) {
            await this.cache.writeLogo(channelId, asset.buffer, asset.contentType);
            return asset;
          }
        } catch {
          // Ignore website icon fallback errors
        }
      }
    }

    this.cache.markLogoFailed(channelId);
    return null;
  }

  async getFlag(countryCode: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!/^[a-z]{2}$/i.test(countryCode)) return null;
    const clean = countryCode.toLowerCase();
    const cached = await this.cache.readFlag(clean);
    if (cached) return cached;

    try {
      const asset = await fetchSafePublicImage(`https://flagcdn.com/w40/${clean}.png`, 4000, 128 * 1024);
      await this.cache.writeFlag(clean, asset.buffer, asset.contentType);
      return asset;
    } catch {
      return null;
    }
  }

  async getSquareIcon(channelId: string, rawSize = 192): Promise<Buffer | null> {
    await this.ensureLoaded();
    const channel = this.channelMap.get(channelId);
    if (!channel) return null;

    const size = rawSize === 512 ? 512 : rawSize === 180 ? 180 : 192;
    const cached = await this.cache.readSquareIcon(channelId, size);
    if (cached) return cached;

    const bgSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1E2430"/>
            <stop offset="100%" stop-color="#0B0D12"/>
          </linearGradient>
        </defs>
        <rect width="${size}" height="${size}" fill="url(#g)"/>
        <rect x="2" y="2" width="${size - 4}" height="${size - 4}" rx="${Math.round(size * 0.22)}" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
      </svg>`
    );

    const innerSize = Math.round(size * 0.72);
    const logo = await this.getLogo(channelId).catch(() => null);

    if (logo) {
      try {
        const fittedLogo = await sharp(logo.buffer, { density: 300 })
          .resize(innerSize, innerSize, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 }
          })
          .png()
          .toBuffer();

        const png = await sharp(bgSvg)
          .composite([{ input: fittedLogo, gravity: 'center' }])
          .png()
          .toBuffer();

        await this.cache.writeSquareIcon(channelId, size, png);
        return png;
      } catch {
        // Fall through to crisp monochrome monogram tile if upstream logo fails to decode
      }
    }

    const words = channel.name
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const initials = (
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`
        : (words[0] || channel.name).slice(0, 2) || 'TV'
    )
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    const fontSize = Math.round(size * 0.34);
    const monoSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#222938"/>
            <stop offset="100%" stop-color="#0B0D12"/>
          </linearGradient>
        </defs>
        <rect width="${size}" height="${size}" fill="url(#g)"/>
        <rect x="2" y="2" width="${size - 4}" height="${size - 4}" rx="${Math.round(size * 0.22)}" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
        <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}" fill="#FFFFFF">${initials || 'TV'}</text>
      </svg>`
    );

    const png = await sharp(monoSvg).png().toBuffer();
    await this.cache.writeSquareIcon(channelId, size, png);
    return png;
  }

  async probeChannelStreams(channelId: string): Promise<ProbedStreamResult[] | null> {
    await this.ensureLoaded();
    const channel = this.channelMap.get(channelId);
    if (!channel) return null;
    const results = await this.booster.probeChannelStreams(channel);
    for (const r of results) {
      if (r.ok) {
        // Record healthy result cleanly in StreamHealthService cache
        await this.streamHealth.checkStreamUrl(r.url, 1500).catch(() => undefined);
      }
    }
    return results;
  }

  async getAllChannelsGzip(): Promise<Buffer> {
    await this.ensureLoaded();
    if (this.allChannelsGzipCache) return this.allChannelsGzipCache;
    const result = await this.queryChannels({ limit: 30000 });
    const gz = zlib.gzipSync(JSON.stringify(result));
    this.allChannelsGzipCache = gz;
    return gz;
  }

  async getHomeFeedGzip(): Promise<Buffer> {
    await this.ensureLoaded();
    if (this.homeFeedGzipCache) return this.homeFeedGzipCache;
    const feed = await this.getHomeFeed();
    const gz = zlib.gzipSync(JSON.stringify(feed));
    this.homeFeedGzipCache = gz;
    return gz;
  }

  async clearCache(): Promise<void> {
    await Promise.all([this.cache.clearAll(), this.streamHealth.clear()]);
    this.snapshot = null;
    this.channelMap.clear();
    this.invalidateResponseCaches();
  }
}
