import type {
  CatalogProvider,
  CatalogSnapshot,
  CategorySummary,
  Channel,
  CountrySummary
} from '../types.ts';
import { AirwaveProvider } from './AirwaveProvider.ts';
import { IPTVOrgProvider } from './IPTVOrgProvider.ts';

function computeChannelRank(ch: Channel): number {
  let score = 0;
  if (ch.hasLogo) score += 40;
  const primary = ch.streams[0];
  if (primary) {
    if (primary.format === 'hls') score += 30;
    if (primary.url.startsWith('https://')) score += 25;
    if (!primary.requiresHeaders) score += 25;
    if (!(primary.labels || []).some((l) => /geo-blocked/i.test(l))) score += 15;
  }
  const q = (ch.quality || '').toLowerCase();
  if (q.includes('1080') || q.includes('4k') || q.includes('2160')) score += 15;
  else if (q.includes('720')) score += 10;
  if (ch.streams.length > 1) score += 8;
  return score;
}

function normalizeNameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function mergeAdditionalChannels(
  snapshot: CatalogSnapshot,
  extraChannels: Channel[]
): CatalogSnapshot {
  if (extraChannels.length === 0) return snapshot;

  const channels: Channel[] = snapshot.channels.map((ch) => ({
    ...ch,
    streams: [...ch.streams],
    logoCandidates: ch.logoCandidates ? [...ch.logoCandidates] : ch.logo ? [ch.logo] : []
  }));

  const byId = new Map<string, Channel>();
  const byNameCountry = new Map<string, Channel>();

  for (const ch of channels) {
    byId.set(ch.id.toLowerCase(), ch);
    const key = `${normalizeNameKey(ch.name)}::${ch.countryCode}`;
    if (!byNameCountry.has(key)) byNameCountry.set(key, ch);
  }

  const countryMap = new Map<string, CountrySummary>(
    snapshot.countries.map((c) => [c.code, { ...c }])
  );
  const categoryMap = new Map<string, CategorySummary>(
    snapshot.categories.map((c) => [c.name.toLowerCase(), { ...c }])
  );
  const languageSet = new Set<string>(snapshot.languages);

  const usedIds = new Set(channels.map((c) => c.id));

  for (const extra of extraChannels) {
    const cleanSlug = normalizeNameKey(extra.name);
    if (!cleanSlug) continue;

    const existing =
      byId.get(extra.id.toLowerCase()) ||
      byNameCountry.get(`${cleanSlug}::${extra.countryCode}`);

    if (existing) {
      const seenUrls = new Set(existing.streams.map((s) => s.url));
      for (const s of extra.streams) {
        if (!seenUrls.has(s.url) && existing.streams.length < 6) {
          existing.streams.push(s);
          seenUrls.add(s.url);
        }
      }
      if (extra.logo) {
        const candidates = existing.logoCandidates || [];
        if (!candidates.includes(extra.logo)) candidates.push(extra.logo);
        existing.logoCandidates = candidates;
        if (!existing.logo) existing.logo = extra.logo;
        existing.hasLogo = true;
      }
      continue;
    }

    let nextId = extra.id;
    let dupCounter = 1;
    while (usedIds.has(nextId)) {
      nextId = `${extra.id}.${dupCounter++}`;
    }
    const added: Channel = { ...extra, id: nextId };
    usedIds.add(nextId);
    channels.push(added);
    byId.set(added.id.toLowerCase(), added);
    byNameCountry.set(`${cleanSlug}::${added.countryCode}`, added);

    const cSummary = countryMap.get(added.countryCode);
    if (cSummary) {
      cSummary.count += 1;
    } else {
      countryMap.set(added.countryCode, {
        code: added.countryCode,
        name: added.country,
        flag: added.countryFlag,
        count: 1
      });
    }

    for (const cat of added.categories) {
      const catKey = cat.toLowerCase();
      const catSummary = categoryMap.get(catKey);
      if (catSummary) {
        catSummary.count += 1;
      } else {
        categoryMap.set(catKey, {
          id: catKey,
          name: cat,
          count: 1
        });
      }
    }

    for (const lang of added.languages) {
      if (lang) languageSet.add(lang);
    }
  }

  return {
    ...snapshot,
    channels,
    countries: Array.from(countryMap.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    ),
    categories: Array.from(categoryMap.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    ),
    languages: Array.from(languageSet).sort((a, b) => a.localeCompare(b))
  };
}

/**
 * FreeTVGardenProvider aggregates public channel listings referenced by https://freetvgarden.com/
 * (iptv-org community directory) enriched with public FAST & open IPTV feeds from
 * https://github.com/mrpentestrz/airwavetv without hosting streams.
 */
export class FreeTVGardenProvider implements CatalogProvider {
  readonly name = 'FreeTV Garden (iptv-org + AirwaveTV multi-source)';
  private readonly iptvOrgProvider: IPTVOrgProvider;
  private readonly airwaveProvider: AirwaveProvider;

  constructor(
    iptvOrgProvider: IPTVOrgProvider = new IPTVOrgProvider(),
    airwaveProvider: AirwaveProvider = new AirwaveProvider()
  ) {
    this.iptvOrgProvider = iptvOrgProvider;
    this.airwaveProvider = airwaveProvider;
  }

  async fetchCatalog(previousChannelIds?: Set<string>): Promise<CatalogSnapshot> {
    const [iptvSnapshot, airwaveChannels] = await Promise.all([
      this.iptvOrgProvider.fetchCatalog(previousChannelIds),
      this.airwaveProvider.fetchAllChannels().catch(() => [] as Channel[])
    ]);

    const merged = mergeAdditionalChannels(iptvSnapshot, airwaveChannels);

    const sorted = [...merged.channels].sort((a, b) => {
      const diff = computeChannelRank(b) - computeChannelRank(a);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });

    return {
      ...merged,
      cacheVersion: 3,
      source: 'FreeTV Garden (iptv-org) + AirwaveTV (Free-TV / FAST)',
      channels: sorted
    };
  }
}
