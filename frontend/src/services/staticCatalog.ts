import { matchesChannelQuery } from '../utils/channelSearch';
import type {
  CategorySummary,
  Channel,
  ChannelQueryResult,
  CountrySummary,
  CustomApiSource,
  HealthStatus,
  HomeFeedResult,
  StreamFormat,
  StreamOption
} from '../types/tv';

interface StaticCatalogSnapshot {
  updatedAt: number;
  source: string;
  stale: boolean;
  channels: Channel[];
  countries: CountrySummary[];
  categories: CategorySummary[];
  languages: string[];
}

const DB_NAME = 'vistra_tv_static_db';
const DB_STORE = 'kv';
const CACHE_KEY = 'catalog_snapshot_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SOURCES_KEY = 'vistra_static_sources_v1';
const CLONES_KEY = 'vistra_static_clones_v1';
const DEAD_KEY = 'vistra_static_dead_v1';

const IPTV_ENDPOINTS = {
  channels: 'https://iptv-org.github.io/api/channels.json',
  streams: 'https://iptv-org.github.io/api/streams.json',
  logos: 'https://iptv-org.github.io/api/logos.json',
  feeds: 'https://iptv-org.github.io/api/feeds.json',
  countries: 'https://iptv-org.github.io/api/countries.json',
  categories: 'https://iptv-org.github.io/api/categories.json',
  languages: 'https://iptv-org.github.io/api/languages.json',
  blocklist: 'https://iptv-org.github.io/api/blocklist.json'
} as const;

const PUBLIC_M3U_FEEDS = [
  {
    id: 'free-tv',
    name: 'Free-TV IPTV',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
    defaultCountry: 'INT'
  },
  {
    id: 'freecasthub',
    name: 'FreeCastHub',
    url: 'https://raw.githubusercontent.com/freecasthub/public-iptv/main/playlist.m3u',
    defaultCountry: 'US'
  },
  {
    id: 'roku',
    name: 'Roku Channel',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/refs/heads/main/playlists/roku_all.m3u',
    defaultCountry: 'US'
  }
];

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(DB_STORE)) {
          req.result.createObjectStore(DB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClear(): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, val: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore quota issues
  }
}

function isSafePublicHttp(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.hostname === 'localhost' || /^127\.|^10\.|^192\.168\./.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function detectFormat(url: string): StreamFormat {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.m3u8') || url.toLowerCase().includes('.m3u8')) return 'hls';
  if (clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov')) return 'mp4';
  return 'other';
}

function inferCategory(groupTitle: string, name: string): string {
  const combined = `${groupTitle} ${name}`.toLowerCase();
  if (/\b(sports?|cricket|football|soccer|tennis|nba|nfl|racing|motorsports?|espn)\b/.test(combined)) return 'Sports';
  if (/\b(news|cnn|bbc|al jazeera|euronews|bloomberg|cnbc|aaj tak|weather)\b/.test(combined)) return 'News';
  if (/\b(kids?|cartoons?|nick|disney|animat\w*|toon\w*|baby|junior)\b/.test(combined)) return 'Kids';
  if (/\b(movies?|cinema|films?|horror|thriller|bollywood|hollywood|cine)\b/.test(combined)) return 'Movies';
  if (/\b(music|mtv|vh1|vevo|9xm|hits?|rock|jazz|concerts?)\b/.test(combined)) return 'Music';
  if (/\b(docs?|documentar\w+|history|science|nature|discover\w*|natgeo|nasa)\b/.test(combined)) return 'Documentary';
  if (/\b(entertainment|entertain|drama|shows?|reality|series|comedy)\b/.test(combined)) return 'Entertainment';
  return 'General';
}

function parseExtInfAttrs(line: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    attrs[m[1].toLowerCase()] = m[2];
  }
  return attrs;
}

function parseM3U(text: string, sourceId: string, defaultCountry = 'INT'): Channel[] {
  const lines = text.split(/\r?\n/);
  const channels: Channel[] = [];
  const regionNames =
    typeof Intl !== 'undefined' && Intl.DisplayNames
      ? new Intl.DisplayNames(['en'], { type: 'region' })
      : null;

  let meta: {
    name: string;
    tvgId: string;
    logo: string;
    category: string;
    countryCode: string;
    language: string;
    quality?: string;
    hasDrm: boolean;
  } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attrs = parseExtInfAttrs(line);
      const comma = line.lastIndexOf(',');
      const title = comma >= 0 ? line.slice(comma + 1).trim() : '';
      const rawName = (attrs['tvg-name'] || title || 'Live Channel')
        .replace(/[\u24B6-\u24E9]/g, '')
        .replace(/\[(?:Geo-blocked|Not 24\/7)\]/gi, '')
        .trim();
      const qMatch = `${rawName} ${title}`.match(/\b(4K|2160p|1080p|720p|480p)\b/i);
      const tvgId = (attrs['tvg-id'] || '').trim();
      const rawCc = (attrs['tvg-country'] || '').trim().toUpperCase();
      const idCc = tvgId.match(/\.([a-z]{2})$/i)?.[1]?.toUpperCase();
      const cc = /^[A-Z]{2}$/.test(rawCc) ? (rawCc === 'UK' ? 'GB' : rawCc) : idCc || defaultCountry;
      const groupTitle = attrs['group-title'] || '';
      const lang =
        attrs['tvg-language'] ||
        (/\bmalayalam|kerala\b/i.test(`${rawName} ${groupTitle}`)
          ? 'Malayalam'
          : cc === 'US' || cc === 'GB'
            ? 'English'
            : 'International');

      meta = {
        name: rawName || 'Live Channel',
        tvgId,
        logo: isSafePublicHttp(attrs['tvg-logo'] || '') || '',
        category: inferCategory(groupTitle, rawName),
        countryCode: cc === 'UK' ? 'GB' : cc,
        language: lang,
        quality: qMatch ? qMatch[1] : undefined,
        hasDrm: false
      };
      continue;
    }

    if (line.startsWith('#KODIPROP:')) {
      if (meta) meta.hasDrm = true;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (!meta || meta.hasDrm) {
      meta = null;
      continue;
    }

    const safeStream = isSafePublicHttp(line);
    if (!safeStream || /twitch\.tv|youtube\.com|youtu\.be|dailymotion\.com|vimeo\.com/i.test(safeStream)) {
      meta = null;
      continue;
    }
    const format = detectFormat(safeStream);
    if (format === 'other' && !/stream|playlist|manifest|live|hls|m3u8/i.test(safeStream)) {
      meta = null;
      continue;
    }

    let countryName = meta.countryCode === 'INT' ? 'International' : meta.countryCode;
    if (meta.countryCode !== 'INT' && regionNames) {
      try {
        countryName = regionNames.of(meta.countryCode) || meta.countryCode;
      } catch {
        // Ignore unknown region
      }
    }

    const id =
      meta.tvgId ||
      `static.${sourceId}.${channels.length}.${meta.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`;

    channels.push({
      id,
      name: meta.name,
      logo: meta.logo,
      hasLogo: Boolean(meta.logo),
      country: countryName,
      countryCode: meta.countryCode,
      countryFlag: '',
      language: meta.language,
      languages: [meta.language],
      category: meta.category,
      categories: [meta.category],
      streamUrl: safeStream,
      streams: [
        {
          url: safeStream,
          quality: meta.quality || null,
          labels: [],
          format,
          requiresHeaders: false
        }
      ],
      quality: meta.quality,
      isKerala: /malayalam|kerala/i.test(`${meta.name} ${meta.language}`),
      isRecentlyAdded: false,
      isLive: true,
      isFavorite: false
    });
    meta = null;
  }
  return channels;
}

function parseJsonFeed(raw: unknown): Channel[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { channels?: unknown[] }).channels)
      ? (raw as { channels: unknown[] }).channels
      : [];
  const out: Channel[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = isSafePublicHttp(String(obj.streamUrl || obj.url || obj.stream || ''));
    if (!url) continue;
    const name = String(obj.name || obj.title || 'Custom Channel').trim();
    const logo = isSafePublicHttp(String(obj.logo || obj.icon || '')) || '';
    const country = String(obj.country || 'International').trim();
    const countryCode = String(obj.countryCode || (country.length === 2 ? country : 'IN')).toUpperCase();
    const language = String(obj.language || 'International').trim();
    const category = String(obj.category || 'General').trim();
    out.push({
      id: String(obj.id || `static.json.${out.length}`),
      name,
      logo,
      hasLogo: Boolean(logo),
      country,
      countryCode,
      countryFlag: '',
      language,
      languages: [language],
      category,
      categories: [category],
      streamUrl: url,
      streams: [{ url, quality: null, labels: [], format: detectFormat(url), requiresHeaders: false }],
      isKerala: /malayalam|kerala/i.test(`${name} ${language}`),
      isRecentlyAdded: true,
      isLive: true,
      isFavorite: false
    });
  }
  return out;
}

let memorySnapshot: StaticCatalogSnapshot | null = null;
let inflightLoad: Promise<StaticCatalogSnapshot> | null = null;
let lastStaticError: string | null = null;

async function fetchJsonStrict<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

async function fetchFreshSnapshot(): Promise<StaticCatalogSnapshot> {
  const [rawChannels, rawStreams, rawLogos, rawFeeds, rawCountries, rawCategories, rawLangs, rawBlocklist] =
    await Promise.all([
      fetchJsonStrict<Array<{ id: string; name: string; alt_names?: string[]; country: string; categories?: string[]; is_nsfw?: boolean; closed?: string | null; network?: string | null; website?: string | null }>>(IPTV_ENDPOINTS.channels),
      fetchJsonStrict<Array<{ channel: string | null; url: string; quality?: string | null; user_agent?: string | null; referrer?: string | null }>>(IPTV_ENDPOINTS.streams),
      fetchJsonStrict<Array<{ channel: string; url: string; width?: number; height?: number; format?: string | null }>>(IPTV_ENDPOINTS.logos),
      fetchJsonStrict<Array<{ channel: string; broadcast_area?: string[]; languages?: string[] }>>(IPTV_ENDPOINTS.feeds),
      fetchJsonStrict<Array<{ name: string; code: string; flag?: string }>>(IPTV_ENDPOINTS.countries),
      fetchJsonStrict<Array<{ id: string; name: string; description?: string }>>(IPTV_ENDPOINTS.categories),
      fetchJsonStrict<Array<{ code: string; name: string }>>(IPTV_ENDPOINTS.languages),
      fetchJsonStrict<Array<{ channel: string }>>(IPTV_ENDPOINTS.blocklist).catch(() => [])
    ]);

  const m3uResults = await Promise.allSettled(
    PUBLIC_M3U_FEEDS.map(async (f) => {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return [] as Channel[];
      return parseM3U(await r.text(), f.id, f.defaultCountry);
    })
  );

  const blocked = new Set(rawBlocklist.map((b) => b.channel));
  const countryMeta = new Map(rawCountries.map((c) => [c.code.toUpperCase(), c]));
  const catMeta = new Map(rawCategories.map((c) => [c.id.toLowerCase(), c]));
  const langMeta = new Map(rawLangs.map((l) => [l.code.toLowerCase(), l.name]));

  const streamsByChannel = new Map<string, StreamOption[]>();
  for (const s of rawStreams) {
    if (!s.channel || !s.url) continue;
    const safe = isSafePublicHttp(s.url);
    if (!safe) continue;
    const opt: StreamOption = {
      url: safe,
      quality: s.quality || null,
      labels: [],
      format: detectFormat(safe),
      requiresHeaders: Boolean(s.referrer || s.user_agent)
    };
    const arr = streamsByChannel.get(s.channel);
    if (arr) {
      if (arr.length < 4 && !arr.some((x) => x.url === safe)) arr.push(opt);
    } else {
      streamsByChannel.set(s.channel, [opt]);
    }
  }

  const logosByChannel = new Map<string, string>();
  for (const l of rawLogos) {
    if (!l.channel || !l.url || logosByChannel.has(l.channel)) continue;
    const safe = isSafePublicHttp(l.url);
    if (safe) logosByChannel.set(l.channel, safe);
  }

  const feedsByChannel = new Map<string, { languages: string[]; isKerala: boolean }>();
  for (const f of rawFeeds) {
    if (!f.channel) continue;
    const cur = feedsByChannel.get(f.channel) || { languages: [], isKerala: false };
    if ((f.broadcast_area || []).includes('s/IN-KL')) cur.isKerala = true;
    for (const lc of f.languages || []) {
      const name = langMeta.get(lc.toLowerCase()) || lc;
      if (!cur.languages.includes(name)) cur.languages.push(name);
      if (lc.toLowerCase() === 'mal') cur.isKerala = true;
    }
    feedsByChannel.set(f.channel, cur);
  }

  const channels: Channel[] = [];
  const byKey = new Map<string, Channel>();
  const countryCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const languageSet = new Set<string>();

  for (const raw of rawChannels) {
    if (!raw.id || !raw.name || raw.is_nsfw || raw.closed || blocked.has(raw.id)) continue;
    const streams = streamsByChannel.get(raw.id);
    if (!streams || streams.length === 0) continue;

    const cc = (raw.country || '').toUpperCase();
    const cm = countryMeta.get(cc);
    const feed = feedsByChannel.get(raw.id);
    const cats = (raw.categories || []).map((id) => catMeta.get(id.toLowerCase())?.name || id).filter(Boolean);
    const finalCats = cats.length > 0 ? cats : ['General'];
    const langs = feed?.languages.length ? feed.languages : [cc === 'IN' ? 'Regional / Indian' : 'International'];
    const logo = logosByChannel.get(raw.id) || '';
    const ch: Channel = {
      id: raw.id,
      name: raw.name.trim(),
      altNames: raw.alt_names,
      logo,
      hasLogo: Boolean(logo),
      country: cm?.name || cc || 'International',
      countryCode: cc || 'INT',
      countryFlag: cm?.flag || '',
      language: langs[0],
      languages: langs,
      category: finalCats[0],
      categories: finalCats,
      streamUrl: streams[0].url,
      streams,
      quality: streams[0].quality || undefined,
      isKerala: Boolean(feed?.isKerala && cc === 'IN'),
      isRecentlyAdded: false,
      isLive: true,
      isFavorite: false,
      network: raw.network || null,
      website: raw.website || null
    };

    channels.push(ch);
    byKey.set(ch.id.toLowerCase(), ch);
    byKey.set(`${ch.name.toLowerCase().replace(/[^a-z0-9]/g, '')}::${cc}`, ch);
    countryCounts.set(ch.countryCode, (countryCounts.get(ch.countryCode) || 0) + 1);
    for (const c of finalCats) categoryCounts.set(c, (categoryCounts.get(c) || 0) + 1);
    for (const l of langs) languageSet.add(l);
  }

  for (const res of m3uResults) {
    if (res.status !== 'fulfilled') continue;
    for (const extra of res.value) {
      const slug = `${extra.name.toLowerCase().replace(/[^a-z0-9]/g, '')}::${extra.countryCode}`;
      const existing = byKey.get(extra.id.toLowerCase()) || byKey.get(slug);
      if (existing) {
        if (!existing.streams.some((s) => s.url === extra.streamUrl) && existing.streams.length < 6) {
          existing.streams.push(...extra.streams);
        }
        if (!existing.logo && extra.logo) {
          existing.logo = extra.logo;
          existing.hasLogo = true;
        }
        continue;
      }
      channels.push(extra);
      byKey.set(extra.id.toLowerCase(), extra);
      byKey.set(slug, extra);
      countryCounts.set(extra.countryCode, (countryCounts.get(extra.countryCode) || 0) + 1);
      for (const c of extra.categories) categoryCounts.set(c, (categoryCounts.get(c) || 0) + 1);
      for (const l of extra.languages) languageSet.add(l);
    }
  }

  channels.sort((a, b) => (b.hasLogo ? 1 : 0) - (a.hasLogo ? 1 : 0) || a.name.localeCompare(b.name));

  const countries: CountrySummary[] = Array.from(countryCounts.entries())
    .map(([code, count]) => ({
      code,
      name: countryMeta.get(code)?.name || (code === 'INT' ? 'International' : code),
      flag: countryMeta.get(code)?.flag || '',
      count
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const categories: CategorySummary[] = Array.from(categoryCounts.entries())
    .map(([name, count]) => ({
      id: name.toLowerCase(),
      name,
      count,
      description: catMeta.get(name.toLowerCase())?.description
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    updatedAt: Date.now(),
    source: 'iptv-org + AirwaveTV (Static Browser Mode)',
    stale: false,
    channels,
    countries,
    categories,
    languages: Array.from(languageSet).sort((a, b) => a.localeCompare(b))
  };
}

async function applyCustomAndDead(base: StaticCatalogSnapshot): Promise<StaticCatalogSnapshot> {
  const clones = readLocal<Channel[]>(CLONES_KEY, []);
  const sources = readLocal<CustomApiSource[]>(SOURCES_KEY, []);
  const extra: Channel[] = [...clones];

  for (const src of sources) {
    if (!src.enabled) continue;
    try {
      const r = await fetch(src.url, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const items = src.type === 'm3u' ? parseM3U(await r.text(), src.id) : parseJsonFeed(await r.json());
      extra.push(...items);
    } catch {
      // Keep remaining sources working
    }
  }

  const deadSet = new Set(readLocal<string[]>(DEAD_KEY, []));
  const channels = [...extra, ...base.channels].map((ch) => ({
    ...ch,
    healthStatus: deadSet.has(ch.streamUrl) ? ('dead' as const) : undefined
  }));
  return { ...base, channels };
}

async function ensureStaticSnapshot(force = false): Promise<StaticCatalogSnapshot> {
  if (memorySnapshot && !force && Date.now() - memorySnapshot.updatedAt < CACHE_TTL_MS) {
    return memorySnapshot;
  }
  if (inflightLoad && !force) return inflightLoad;

  inflightLoad = (async () => {
    if (!force) {
      const cached = await idbGet<StaticCatalogSnapshot>(CACHE_KEY);
      if (cached && cached.channels?.length > 0) {
        const applied = await applyCustomAndDead(cached);
        memorySnapshot = applied;
        if (Date.now() - cached.updatedAt > CACHE_TTL_MS) {
          void fetchFreshSnapshot()
            .then(async (fresh) => {
              await idbSet(CACHE_KEY, fresh);
              memorySnapshot = await applyCustomAndDead(fresh);
            })
            .catch(() => undefined);
        }
        return applied;
      }
    }

    try {
      const fresh = await fetchFreshSnapshot();
      lastStaticError = null;
      await idbSet(CACHE_KEY, fresh);
      memorySnapshot = await applyCustomAndDead(fresh);
      return memorySnapshot;
    } catch (err) {
      lastStaticError = err instanceof Error ? err.message : 'Unable to reach channel directory';
      const fallback = await idbGet<StaticCatalogSnapshot>(CACHE_KEY);
      if (fallback) {
        memorySnapshot = await applyCustomAndDead({ ...fallback, stale: true });
        return memorySnapshot;
      }
      throw err;
    } finally {
      inflightLoad = null;
    }
  })();

  return inflightLoad;
}

export async function staticFetchHealth(): Promise<HealthStatus> {
  try {
    const snap = await ensureStaticSnapshot();
    return {
      ok: true,
      app: 'VISTRA TV',
      version: '1.0.0',
      ready: true,
      channelCount: snap.channels.length,
      countryCount: snap.countries.length,
      categoryCount: snap.categories.length,
      updatedAt: snap.updatedAt,
      stale: snap.stale,
      isRefreshing: Boolean(inflightLoad),
      source: snap.source,
      lastError: lastStaticError
    };
  } catch {
    return {
      ok: false,
      app: 'VISTRA TV',
      version: '1.0.0',
      ready: false,
      channelCount: 0,
      countryCount: 0,
      categoryCount: 0,
      updatedAt: null,
      stale: true,
      isRefreshing: false,
      source: 'Static Browser Mode',
      lastError: lastStaticError
    };
  }
}

export async function staticFetchHomeFeed(): Promise<HomeFeedResult> {
  const snap = await ensureStaticSnapshot();
  const active = snap.channels.filter((c) => c.healthStatus !== 'dead');
  const kerala = active.filter((c) => c.isKerala);
  const india = active.filter((c) => c.countryCode === 'IN');
  const sports = active.filter((c) => c.categories.some((x) => x.toLowerCase() === 'sports'));
  const news = active.filter((c) => c.categories.some((x) => x.toLowerCase() === 'news'));
  const entertainment = active.filter((c) => c.categories.some((x) => x.toLowerCase() === 'entertainment'));
  const music = active.filter((c) => c.categories.some((x) => x.toLowerCase() === 'music'));
  const intl = active.filter((c) => c.countryCode !== 'IN');

  return {
    hero: [...kerala.slice(0, 2), ...india.slice(0, 2), ...sports.slice(0, 2), ...intl.slice(0, 2)].slice(0, 8),
    sections: {
      popular: active.slice(0, 18),
      india: india.slice(0, 18),
      malayalam: kerala.slice(0, 18),
      news: news.slice(0, 18),
      entertainment: entertainment.slice(0, 18),
      sports: sports.slice(0, 18),
      music: music.slice(0, 18),
      international: intl.slice(0, 18),
      recentlyAdded: active.filter((c) => c.isRecentlyAdded).slice(0, 18)
    },
    meta: {
      totalChannels: active.length,
      indiaCount: india.length,
      malayalamCount: kerala.length,
      updatedAt: snap.updatedAt,
      stale: snap.stale,
      source: snap.source,
      lastError: lastStaticError
    }
  };
}

export async function staticFetchFilters() {
  const snap = await ensureStaticSnapshot();
  return {
    countries: snap.countries,
    categories: snap.categories,
    languages: snap.languages,
    totalChannels: snap.channels.length
  };
}

export async function staticFetchChannels(params: {
  q?: string;
  country?: string;
  category?: string;
  kerala?: boolean;
  language?: string;
  sort?: 'recommended' | 'name' | 'country';
  page?: number;
  limit?: number | 'all';
}): Promise<ChannelQueryResult> {
  const snap = await ensureStaticSnapshot();
  const country = (params.country || '').toLowerCase();
  const category = (params.category || '').toLowerCase();
  const language = (params.language || '').toLowerCase();
  const q = (params.q || '').trim();

  let filtered = snap.channels.filter((ch) => {
    if (ch.healthStatus === 'dead') return false;
    if (country && country !== 'all') {
      if (country === 'other') {
        if (['IN', 'US', 'GB'].includes(ch.countryCode)) return false;
      } else if (ch.countryCode.toLowerCase() !== country && ch.country.toLowerCase() !== country) {
        return false;
      }
    }
    if (params.kerala && !ch.isKerala) return false;
    if (language && language !== 'all' && !ch.languages.some((l) => l.toLowerCase() === language)) {
      return false;
    }
    if (category && category !== 'all' && !ch.categories.some((c) => c.toLowerCase() === category)) {
      return false;
    }
    if (q && !matchesChannelQuery(ch, q)) return false;
    return true;
  });

  if (params.sort === 'name') {
    filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  } else if (params.sort === 'country') {
    filtered = [...filtered].sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
  }

  const page = Math.max(1, params.page || 1);
  const limit = params.limit === 'all' ? 30000 : params.limit || 200;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    channels: paged,
    total: filtered.length,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(filtered.length / limit))
  };
}

export async function staticFetchChannelDetails(id: string): Promise<{ channel: Channel; suggestions: Channel[] }> {
  const snap = await ensureStaticSnapshot();
  const channel = snap.channels.find((c) => c.id === id);
  if (!channel) throw new Error('Channel not found');
  const suggestions = snap.channels
    .filter((c) => c.id !== id && c.healthStatus !== 'dead' && (c.category === channel.category || c.countryCode === channel.countryCode))
    .slice(0, 8);
  return { channel, suggestions };
}

export async function staticFetchChannelsBatch(ids: string[]): Promise<{ channels: Channel[] }> {
  const snap = await ensureStaticSnapshot();
  const map = new Map(snap.channels.map((c) => [c.id, c]));
  return { channels: ids.map((id) => map.get(id)).filter((c): c is Channel => Boolean(c)) };
}

export async function staticRefreshCatalog() {
  memorySnapshot = null;
  const snap = await ensureStaticSnapshot(true);
  return { ok: true, updatedAt: snap.updatedAt, channelCount: snap.channels.length, stale: snap.stale };
}

export async function staticClearCache() {
  memorySnapshot = null;
  writeLocal(DEAD_KEY, []);
  await idbClear();
  return { ok: true };
}

export function staticGetCustomSources() {
  return {
    sources: readLocal<CustomApiSource[]>(SOURCES_KEY, []),
    manualChannels: readLocal<Channel[]>(CLONES_KEY, [])
  };
}

export async function staticAddCustomSource(input: { name: string; url: string; type: 'm3u' | 'json' }) {
  const safe = isSafePublicHttp(input.url);
  if (!safe) throw new Error('Only public http/https URLs are permitted.');
  const sources = readLocal<CustomApiSource[]>(SOURCES_KEY, []);
  const source: CustomApiSource = {
    id: `src_${Date.now()}`,
    name: input.name.trim() || new URL(safe).hostname,
    url: safe,
    type: input.type,
    enabled: true,
    lastSyncedAt: Date.now()
  };
  sources.push(source);
  writeLocal(SOURCES_KEY, sources);
  memorySnapshot = null;
  return { ok: true, source, sources };
}

export function staticDeleteCustomSource(id: string) {
  const next = readLocal<CustomApiSource[]>(SOURCES_KEY, []).filter((s) => s.id !== id);
  writeLocal(SOURCES_KEY, next);
  memorySnapshot = null;
  return { ok: true, sources: next };
}

export async function staticDuplicateChannel(id: string, name?: string, streamUrl?: string) {
  const { channel } = await staticFetchChannelDetails(id);
  const clones = readLocal<Channel[]>(CLONES_KEY, []);
  const customStream = streamUrl ? isSafePublicHttp(streamUrl) : null;
  const clone: Channel = {
    ...channel,
    id: `clone.${channel.id}.${Date.now().toString(36)}`,
    name: name?.trim() || `${channel.name} (Copy)`,
    streamUrl: customStream || channel.streamUrl,
    streams: customStream
      ? [{ url: customStream, quality: channel.quality || null, labels: ['Custom'], format: detectFormat(customStream), requiresHeaders: false }, ...channel.streams]
      : channel.streams,
    isRecentlyAdded: true
  };
  clones.unshift(clone);
  writeLocal(CLONES_KEY, clones);
  memorySnapshot = null;
  return { ok: true, channel: clone };
}

export function staticReportDeadStream(url: string) {
  const list = readLocal<string[]>(DEAD_KEY, []);
  if (!list.includes(url)) {
    list.push(url);
    writeLocal(DEAD_KEY, list.slice(-400));
  }
  return { ok: true };
}
