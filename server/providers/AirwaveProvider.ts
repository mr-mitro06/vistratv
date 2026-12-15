import crypto from 'node:crypto';
import type { Channel, StreamFormat, StreamOption } from '../types.ts';
import { assertSafePublicHost, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

export interface AirwaveSourceDef {
  id: string;
  name: string;
  url: string;
  defaultCountryCode: string;
}

// Public open IPTV & FAST TV playlists aggregated by https://github.com/mrpentestrz/airwavetv
export const AIRWAVE_SOURCES: AirwaveSourceDef[] = [
  {
    id: 'free-tv',
    name: 'Free-TV IPTV',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
    defaultCountryCode: 'INT'
  },
  {
    id: 'freecasthub',
    name: 'FreeCastHub',
    url: 'https://raw.githubusercontent.com/freecasthub/public-iptv/main/playlist.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'roku',
    name: 'Roku Channel',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/refs/heads/main/playlists/roku_all.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'lg',
    name: 'LG Channels',
    url: 'https://www.apsattv.com/lg.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'vizio',
    name: 'Vizio WatchFree+',
    url: 'https://www.apsattv.com/vizio.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'xumo',
    name: 'Xumo Play',
    url: 'https://www.apsattv.com/xumo.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'distrotv',
    name: 'DistroTV',
    url: 'https://www.apsattv.com/distro.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'xiaomi',
    name: 'Xiaomi TV+',
    url: 'https://www.apsattv.com/xiaomi.m3u',
    defaultCountryCode: 'INT'
  },
  {
    id: 'firetv',
    name: 'Fire TV Channels',
    url: 'https://www.apsattv.com/firetv.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'tablo',
    name: 'Tablo Free TV',
    url: 'https://www.apsattv.com/tablo.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'klowd',
    name: 'KlowdTV',
    url: 'https://www.apsattv.com/klowd.m3u',
    defaultCountryCode: 'US'
  },
  {
    id: 'cineverse',
    name: 'Cineverse',
    url: 'https://www.apsattv.com/cineverse.m3u',
    defaultCountryCode: 'US'
  }
];

const NON_VIDEO_HOSTS = new Set([
  'twitch.tv',
  'www.twitch.tv',
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'dailymotion.com',
  'www.dailymotion.com',
  'vimeo.com',
  'facebook.com'
]);

const REGION_DISPLAY = new Intl.DisplayNames(['en'], { type: 'region' });

function resolveCountryName(code: string): string {
  if (!code || code === 'INT') return 'International';
  try {
    return REGION_DISPLAY.of(code) || code;
  } catch {
    return 'International';
  }
}

function detectFormat(url: string): StreamFormat {
  const lower = url.toLowerCase();
  const clean = lower.split('?')[0];
  if (clean.endsWith('.m3u8') || lower.includes('.m3u8')) return 'hls';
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

function cleanDisplayName(raw: string): { name: string; labels: string[]; quality?: string } {
  const labels: string[] = [];
  if (/\[Geo-blocked\]/i.test(raw)) labels.push('Geo-blocked');
  if (/\[Not 24\/7\]/i.test(raw)) labels.push('Event');

  const qMatch = raw.match(/\b(4K|2160p|1080p|720p|480p|360p)\b/i);
  const quality = qMatch ? qMatch[1].replace('4k', '4K') : undefined;

  const cleaned = raw
    .replace(/[\u24B6-\u24E9]/g, '')
    .replace(/\[(?:Geo-blocked|Not 24\/7)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { name: cleaned || raw.trim(), labels, quality };
}

function inferCategory(groupTitle: string, name: string): string {
  const g = groupTitle.trim();
  const combined = `${g} ${name}`.toLowerCase();

  if (/\b(sports?|cricket|football|soccer|tennis|nba|nfl|ufc|golf|racing|motorsports?|boxing|wrestling|espn|fox sports|bein)\b/.test(combined)) {
    return 'Sports';
  }
  if (/\b(news|cnn|bbc|al jazeera|euronews|bloomberg|cnbc|msnbc|aaj tak|times now|republic|weather)\b/.test(combined)) {
    return 'News';
  }
  if (/\b(kids?|cartoons?|nick|disney|animat\w*|pbs kids|toon\w*|baby|junior)\b/.test(combined)) {
    return 'Kids';
  }
  if (/\b(movies?|cinema|films?|horror|thriller|sci-fi|action|westerns?|bollywood|hollywood|hallmark|cine)\b/.test(combined)) {
    return 'Movies';
  }
  if (/\b(music|mtv|vh1|vevo|9xm|jalwa|tashan|hits?|rock|jazz|concerts?|hip hop|radio)\b/.test(combined)) {
    return 'Music';
  }
  if (/\b(docs?|documentar\w+|history|science|nature|discover\w*|natgeo|planet|nasa|space|true crime)\b/.test(combined)) {
    return 'Documentary';
  }
  if (/\b(comedy|sitcoms?|laugh|humor)\b/.test(combined)) {
    return 'Comedy';
  }
  if (/\b(food|cooking|kitchen|lifestyle|travel|fashion|home|diy)\b/.test(combined)) {
    return 'Lifestyle';
  }
  if (/\b(entertainment|entertain|drama|shows?|reality|series|live|plus)\b/.test(combined)) {
    return 'Entertainment';
  }
  return 'General';
}

function inferCountryCode(
  attrs: Record<string, string>,
  tvgId: string,
  name: string,
  defaultCountryCode: string
): string {
  const attrCountry = (attrs['tvg-country'] || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(attrCountry)) {
    return attrCountry === 'UK' ? 'GB' : attrCountry;
  }
  const idMatch = tvgId.match(/\.([a-z]{2})$/i);
  if (idMatch) {
    const cc = idMatch[1].toUpperCase();
    return cc === 'UK' ? 'GB' : cc;
  }
  if (/\b(india|bollywood|hindi|tamil|telugu|malayalam|kerala|kannada|punjabi|marathi|bengali|desi|aaj tak|zee|sony|colors|surya|asianet)\b/i.test(name)) {
    return 'IN';
  }
  return defaultCountryCode;
}

export function parseAirwaveM3U(
  content: string,
  source: Pick<AirwaveSourceDef, 'id' | 'name' | 'defaultCountryCode'>
): Channel[] {
  const lines = content.split(/\r?\n/);
  const channels: Channel[] = [];

  let pendingMeta: {
    name: string;
    tvgId: string;
    logo: string;
    category: string;
    countryCode: string;
    language: string;
    labels: string[];
    quality?: string;
    hasDrm: boolean;
    requiresHeaders: boolean;
  } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attrs = parseExtInfAttrs(line);
      const commaIdx = line.lastIndexOf(',');
      const rawTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      const rawName = attrs['tvg-name'] || rawTitle || 'Live Channel';
      const cleaned = cleanDisplayName(rawName);
      const titleMeta = cleanDisplayName(rawTitle || rawName);
      const tvgId = (attrs['tvg-id'] || '').trim();
      const groupTitle = (attrs['group-title'] || '').trim();
      const countryCode = inferCountryCode(attrs, tvgId, cleaned.name, source.defaultCountryCode);
      const language =
        (attrs['tvg-language'] || '').trim() ||
        (/\bmalayalam|kerala\b/i.test(`${cleaned.name} ${groupTitle}`)
          ? 'Malayalam'
          : /\bhindi|bollywood\b/i.test(`${cleaned.name} ${groupTitle}`)
            ? 'Hindi'
            : /\btamil\b/i.test(`${cleaned.name} ${groupTitle}`)
              ? 'Tamil'
              : countryCode === 'US' || countryCode === 'GB'
                ? 'English'
                : 'International');

      pendingMeta = {
        name: cleaned.name,
        tvgId,
        logo: (attrs['tvg-logo'] || '').trim(),
        category: inferCategory(groupTitle, cleaned.name),
        countryCode,
        language,
        labels: Array.from(new Set([...cleaned.labels, ...titleMeta.labels])),
        quality: cleaned.quality || titleMeta.quality,
        hasDrm: false,
        requiresHeaders: Boolean(attrs['http-referrer'] && attrs['http-referrer'].trim())
      };
      continue;
    }

    if (line.startsWith('#KODIPROP:')) {
      if (pendingMeta) pendingMeta.hasDrm = true;
      continue;
    }

    if (line.startsWith('#EXTVLCOPT:')) {
      if (pendingMeta && /http-referrer=/i.test(line)) {
        pendingMeta.requiresHeaders = true;
      }
      continue;
    }

    if (line.startsWith('#')) continue;

    if (!pendingMeta || pendingMeta.hasDrm) {
      pendingMeta = null;
      continue;
    }

    const safeStream = parseSafePublicHttpUrl(line);
    if (!safeStream || NON_VIDEO_HOSTS.has(safeStream.hostname.toLowerCase())) {
      pendingMeta = null;
      continue;
    }

    const format = detectFormat(safeStream.toString());
    if (format === 'other' && !/stream|playlist|manifest|live|hls|m3u8/i.test(safeStream.toString())) {
      pendingMeta = null;
      continue;
    }

    const safeLogoUrl = pendingMeta.logo && parseSafePublicHttpUrl(pendingMeta.logo) ? pendingMeta.logo : '';
    const streamOption: StreamOption = {
      url: safeStream.toString(),
      quality: pendingMeta.quality || null,
      labels: pendingMeta.labels,
      format,
      requiresHeaders: pendingMeta.requiresHeaders
    };

    const canonicalId =
      pendingMeta.tvgId ||
      `airwave.${source.id}.${crypto
        .createHash('sha1')
        .update(`${pendingMeta.name}:${safeStream.toString()}`)
        .digest('hex')
        .slice(0, 10)}`;

    const countryName = resolveCountryName(pendingMeta.countryCode);

    channels.push({
      id: canonicalId,
      name: pendingMeta.name,
      logo: safeLogoUrl,
      logoCandidates: safeLogoUrl ? [safeLogoUrl] : [],
      hasLogo: Boolean(safeLogoUrl),
      country: countryName,
      countryCode: pendingMeta.countryCode,
      countryFlag: '',
      language: pendingMeta.language,
      languages: [pendingMeta.language],
      category: pendingMeta.category,
      categories: [pendingMeta.category],
      streamUrl: streamOption.url,
      streams: [streamOption],
      quality: pendingMeta.quality,
      isKerala: /malayalam|kerala/i.test(`${pendingMeta.name} ${pendingMeta.language}`),
      isRecentlyAdded: false,
      isLive: true,
      isFavorite: false,
      network: source.name,
      labels: pendingMeta.labels
    });

    pendingMeta = null;
  }

  return channels;
}

export class AirwaveProvider {
  async fetchAllChannels(): Promise<Channel[]> {
    const queue = [...AIRWAVE_SOURCES];
    const combined: Channel[] = [];

    const runWorker = async () => {
      while (queue.length > 0) {
        const source = queue.shift();
        if (!source) break;
        try {
          const parsedUrl = parseSafePublicHttpUrl(source.url);
          if (!parsedUrl) continue;
          await assertSafePublicHost(parsedUrl);
          const res = await fetch(parsedUrl.toString(), {
            signal: AbortSignal.timeout(16000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; VistraTV/1.0; +https://localhost)',
              Accept: 'application/x-mpegURL, audio/mpegurl, text/plain, */*'
            }
          });
          if (!res.ok) continue;
          const text = await res.text();
          combined.push(...parseAirwaveM3U(text, source));
        } catch {
          // Continue remaining playlists cleanly if one upstream host fails/times out
        }
      }
    };

    await Promise.all([runWorker(), runWorker(), runWorker()]);
    return combined;
  }
}
