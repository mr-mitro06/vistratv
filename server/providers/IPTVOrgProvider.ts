import type {
  CatalogProvider,
  CatalogSnapshot,
  CategorySummary,
  Channel,
  CountrySummary,
  StreamFormat,
  StreamOption
} from '../types.ts';
import { parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

interface RawChannel {
  id: string;
  name: string;
  alt_names?: string[];
  network?: string | null;
  owners?: string[];
  country: string;
  categories?: string[];
  is_nsfw?: boolean;
  launched?: string | null;
  closed?: string | null;
  website?: string | null;
}

interface RawStream {
  channel: string | null;
  feed?: string | null;
  title?: string;
  url: string;
  quality?: string | null;
  labels?: string[];
  user_agent?: string | null;
  referrer?: string | null;
}

interface RawLogo {
  channel: string;
  feed?: string | null;
  in_use?: boolean;
  tags?: string[];
  width?: number;
  height?: number;
  format?: string | null;
  url: string;
}

interface RawFeed {
  channel: string;
  id: string;
  is_main?: boolean;
  broadcast_area?: string[];
  languages?: string[];
}

interface RawCountry {
  name: string;
  code: string;
  flag?: string;
}

interface RawCategory {
  id: string;
  name: string;
  description?: string;
}

interface RawLanguage {
  code: string;
  name: string;
}

interface RawBlocklist {
  channel: string;
}

const IPTV_ORG_ENDPOINTS = {
  channels: 'https://iptv-org.github.io/api/channels.json',
  streams: 'https://iptv-org.github.io/api/streams.json',
  logos: 'https://iptv-org.github.io/api/logos.json',
  feeds: 'https://iptv-org.github.io/api/feeds.json',
  countries: 'https://iptv-org.github.io/api/countries.json',
  categories: 'https://iptv-org.github.io/api/categories.json',
  languages: 'https://iptv-org.github.io/api/languages.json',
  blocklist: 'https://iptv-org.github.io/api/blocklist.json'
} as const;

const ALLOWED_CATEGORY_LABELS: Record<string, string> = {
  education: 'Educational'
};

function detectStreamFormat(url: string): StreamFormat {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.m3u8') || url.toLowerCase().includes('.m3u8')) return 'hls';
  if (clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov') || clean.endsWith('.m4v')) {
    return 'mp4';
  }
  return 'other';
}

function scoreStream(stream: RawStream, format: StreamFormat): number {
  let score = 0;
  if (format === 'hls') score += 60;
  else if (format === 'mp4') score += 50;

  if (stream.url.startsWith('https://')) score += 35;
  if (!stream.user_agent && !stream.referrer) score += 45;
  if (!(stream.labels || []).some((l) => /geo-blocked/i.test(l))) score += 20;
  if (!(stream.labels || []).some((l) => /not 24\/7/i.test(l))) score += 5;

  const q = (stream.quality || '').toLowerCase();
  if (q.includes('2160') || q.includes('4k')) score += 18;
  else if (q.includes('1080')) score += 15;
  else if (q.includes('720')) score += 12;
  else if (q.includes('576') || q.includes('480')) score += 7;
  return score;
}

function scoreLogo(logo: RawLogo): number {
  let score = 0;
  if (logo.in_use !== false) score += 50;
  if (logo.url.startsWith('https://')) score += 20;
  const fmt = (logo.format || '').toUpperCase();
  if (fmt === 'SVG') score += 25;
  else if (fmt === 'PNG' || fmt === 'WEBP') score += 18;
  if ((logo.tags || []).some((t) => t.toLowerCase() === 'color')) score += 22;
  if (logo.url.includes('upload.wikimedia.org') || logo.url.includes('jiotvimages') || logo.url.includes('sund-images')) {
    score += 18;
  }
  if ((logo.width || 0) >= 120 && (logo.width || 0) <= 1200) score += 10;
  if (!logo.feed) score += 5;
  return score;
}

function countryCodeToFlag(code: string): string {
  if (!code || code.length !== 2) return '';
  const upper = code.toUpperCase();
  return String.fromCodePoint(
    upper.charCodeAt(0) + 127397,
    upper.charCodeAt(1) + 127397
  );
}

function pickNativeName(name: string, altNames: string[] = []): string | undefined {
  const nonAscii = altNames.find((alt) => /[^\x00-\x7F]/.test(alt) && alt.trim() !== name.trim());
  if (nonAscii) return nonAscii.trim();
  return undefined;
}

function isRecentlyLaunched(launched?: string | null): boolean {
  if (!launched) return false;
  const time = Date.parse(launched);
  if (Number.isNaN(time)) return false;
  const days = (Date.now() - time) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 180;
}

async function fetchJson<T>(url: string, timeoutMs = 25000): Promise<T> {
  const parsed = parseSafePublicHttpUrl(url);
  if (!parsed || parsed.hostname !== 'iptv-org.github.io') {
    throw new Error(`Blocked unapproved endpoint: ${url}`);
  }
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'VistraTV/1.0' }
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export class IPTVOrgProvider implements CatalogProvider {
  readonly name = 'IPTV-org Public Directory';

  async fetchCatalog(previousChannelIds?: Set<string>): Promise<CatalogSnapshot> {
    const [
      channelsRes,
      streamsRes,
      countriesRes,
      categoriesRes,
      logosRes,
      feedsRes,
      languagesRes,
      blocklistRes
    ] = await Promise.allSettled([
      fetchJson<RawChannel[]>(IPTV_ORG_ENDPOINTS.channels),
      fetchJson<RawStream[]>(IPTV_ORG_ENDPOINTS.streams),
      fetchJson<RawCountry[]>(IPTV_ORG_ENDPOINTS.countries),
      fetchJson<RawCategory[]>(IPTV_ORG_ENDPOINTS.categories),
      fetchJson<RawLogo[]>(IPTV_ORG_ENDPOINTS.logos),
      fetchJson<RawFeed[]>(IPTV_ORG_ENDPOINTS.feeds),
      fetchJson<RawLanguage[]>(IPTV_ORG_ENDPOINTS.languages),
      fetchJson<RawBlocklist[]>(IPTV_ORG_ENDPOINTS.blocklist)
    ]);

    if (channelsRes.status !== 'fulfilled') throw channelsRes.reason;
    if (streamsRes.status !== 'fulfilled') throw streamsRes.reason;
    if (countriesRes.status !== 'fulfilled') throw countriesRes.reason;
    if (categoriesRes.status !== 'fulfilled') throw categoriesRes.reason;

    const rawChannels = channelsRes.value;
    const rawStreams = streamsRes.value;
    const rawCountries = countriesRes.value;
    const rawCategories = categoriesRes.value;
    const rawLogos = logosRes.status === 'fulfilled' ? logosRes.value : [];
    const rawFeeds = feedsRes.status === 'fulfilled' ? feedsRes.value : [];
    const rawLanguages = languagesRes.status === 'fulfilled' ? languagesRes.value : [];
    const rawBlocklist = blocklistRes.status === 'fulfilled' ? blocklistRes.value : [];

    const blockedIds = new Set(rawBlocklist.map((b) => b.channel));
    const countryMap = new Map(rawCountries.map((c) => [c.code.toUpperCase(), c]));
    const categoryMap = new Map(
      rawCategories.map((c) => [
        c.id.toLowerCase(),
        {
          id: c.id.toLowerCase(),
          name: ALLOWED_CATEGORY_LABELS[c.id.toLowerCase()] || c.name,
          description: c.description
        }
      ])
    );
    const languageMap = new Map(rawLanguages.map((l) => [l.code.toLowerCase(), l.name]));

    const streamsByChannel = new Map<string, Array<StreamOption & { _score: number }>>();
    for (const s of rawStreams) {
      if (!s.channel) continue;
      const safeUrl = parseSafePublicHttpUrl(s.url);
      if (!safeUrl) continue;
      const format = detectStreamFormat(safeUrl.toString());
      const score = scoreStream(s, format);
      const option: StreamOption & { _score: number } = {
        url: safeUrl.toString(),
        quality: s.quality || null,
        labels: s.labels || [],
        format,
        feed: s.feed || null,
        requiresHeaders: Boolean(s.user_agent || s.referrer),
        _score: score
      };
      const list = streamsByChannel.get(s.channel);
      if (list) list.push(option);
      else streamsByChannel.set(s.channel, [option]);
    }

    const logosByChannel = new Map<string, RawLogo[]>();
    for (const l of rawLogos) {
      if (!l.channel || !l.url) continue;
      if (!parseSafePublicHttpUrl(l.url)) continue;
      const list = logosByChannel.get(l.channel);
      if (list) list.push(l);
      else logosByChannel.set(l.channel, [l]);
    }

    const feedsByChannel = new Map<string, RawFeed[]>();
    for (const f of rawFeeds) {
      if (!f.channel) continue;
      const list = feedsByChannel.get(f.channel);
      if (list) list.push(f);
      else feedsByChannel.set(f.channel, [f]);
    }

    const channels: Channel[] = [];
    const countryCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();
    const languageSet = new Set<string>();

    for (const raw of rawChannels) {
      if (!raw.id || !raw.name) continue;
      if (raw.is_nsfw || raw.closed || blockedIds.has(raw.id)) continue;

      const rawCatIds = (raw.categories || []).map((c) => c.toLowerCase());
      if (rawCatIds.includes('xxx')) continue;

      const candidateStreams = streamsByChannel.get(raw.id);
      if (!candidateStreams || candidateStreams.length === 0) continue;

      candidateStreams.sort((a, b) => b._score - a._score);
      const topStreams: StreamOption[] = [];
      const seenUrls = new Set<string>();
      for (const s of candidateStreams) {
        if (seenUrls.has(s.url)) continue;
        seenUrls.add(s.url);
        const { _score: _unused, ...clean } = s;
        topStreams.push(clean);
        if (topStreams.length >= 4) break;
      }

      const primaryStream = topStreams[0];
      const countryCode = (raw.country || '').toUpperCase();
      const countryMeta = countryMap.get(countryCode);
      const countryName = countryMeta?.name || countryCode || 'International';
      const countryFlag = countryMeta?.flag || countryCodeToFlag(countryCode);

      const channelFeeds = feedsByChannel.get(raw.id) || [];
      const langNames: string[] = [];
      const seenLangs = new Set<string>();
      let isKerala = false;

      for (const f of channelFeeds) {
        for (const area of f.broadcast_area || []) {
          if (area === 's/IN-KL') isKerala = true;
        }
        for (const langCode of f.languages || []) {
          const langName = languageMap.get(langCode.toLowerCase()) || langCode;
          if (!seenLangs.has(langName)) {
            seenLangs.add(langName);
            langNames.push(langName);
          }
          if (langCode.toLowerCase() === 'mal' && countryCode === 'IN') {
            isKerala = true;
          }
        }
      }

      const primaryLanguage = langNames[0] || (countryCode === 'IN' ? 'Regional / Indian' : 'International');
      if (langNames.length > 0) {
        for (const l of langNames) languageSet.add(l);
      }

      const normalizedCats = rawCatIds
        .map((id) => categoryMap.get(id)?.name || (id.charAt(0).toUpperCase() + id.slice(1)))
        .filter(Boolean);
      const primaryCategory = normalizedCats[0] || 'General';
      const finalCats = normalizedCats.length > 0 ? normalizedCats : ['General'];

      const rawChannelLogos = logosByChannel.get(raw.id) || [];
      const sortedLogoUrls = [...rawChannelLogos]
        .sort((a, b) => scoreLogo(b) - scoreLogo(a))
        .map((l) => l.url)
        .filter((u, idx, arr) => arr.indexOf(u) === idx)
        .slice(0, 4);
      const logoUrl = sortedLogoUrls[0] || '';
      const hasWebsiteIcon = Boolean(raw.website && parseSafePublicHttpUrl(raw.website));
      const isNewFromSync = Boolean(
        previousChannelIds && previousChannelIds.size > 0 && !previousChannelIds.has(raw.id)
      );

      const channel: Channel = {
        id: raw.id,
        name: raw.name.trim(),
        nativeName: pickNativeName(raw.name, raw.alt_names),
        altNames: (raw.alt_names || []).map((a) => a.trim()).filter(Boolean),
        owners: (raw.owners || []).map((o) => o.trim()).filter(Boolean),
        logo: logoUrl,
        logoCandidates: sortedLogoUrls,
        hasLogo: Boolean(logoUrl || hasWebsiteIcon),
        country: countryName,
        countryCode,
        countryFlag,
        language: primaryLanguage,
        languages: langNames,
        category: primaryCategory,
        categories: finalCats,
        streamUrl: primaryStream.url,
        streams: topStreams,
        quality: primaryStream.quality || undefined,
        isKerala,
        isRecentlyAdded: isNewFromSync || isRecentlyLaunched(raw.launched),
        isLive: true,
        isFavorite: false,
        network: raw.network || null,
        website: raw.website || null,
        labels: primaryStream.labels
      };

      channels.push(channel);
      countryCounts.set(countryCode, (countryCounts.get(countryCode) || 0) + 1);
      for (const cat of finalCats) {
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      }
    }

    const countries: CountrySummary[] = Array.from(countryCounts.entries())
      .map(([code, count]) => {
        const meta = countryMap.get(code);
        return {
          code,
          name: meta?.name || code || 'International',
          flag: meta?.flag || countryCodeToFlag(code),
          count
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const categories: CategorySummary[] = Array.from(categoryCounts.entries())
      .map(([name, count]) => {
        const matched = Array.from(categoryMap.values()).find((c) => c.name === name);
        return {
          id: matched?.id || name.toLowerCase(),
          name,
          count,
          description: matched?.description
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    return {
      cacheVersion: 2,
      updatedAt: Date.now(),
      source: 'FreeTV Garden / iptv-org',
      stale: false,
      channels,
      countries,
      categories,
      languages: Array.from(languageSet).sort((a, b) => a.localeCompare(b))
    };
  }
}
