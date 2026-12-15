export type StreamFormat = 'hls' | 'mp4' | 'other';

export interface StreamOption {
  url: string;
  quality?: string | null;
  labels: string[];
  format: StreamFormat;
  feed?: string | null;
  requiresHeaders: boolean;
}

export interface Channel {
  id: string;
  name: string;
  nativeName?: string;
  altNames?: string[];
  owners?: string[];
  logo: string;
  logoCandidates?: string[];
  hasLogo: boolean;
  country: string;
  countryCode: string;
  countryFlag: string;
  language: string;
  languages: string[];
  category: string;
  categories: string[];
  streamUrl: string;
  streams: StreamOption[];
  quality?: string;
  isKerala: boolean;
  isRecentlyAdded: boolean;
  isLive: boolean;
  isFavorite: boolean;
  healthStatus?: 'alive' | 'dead' | 'unknown';
  network?: string | null;
  website?: string | null;
  labels?: string[];
}

export interface CountrySummary {
  code: string;
  name: string;
  flag: string;
  count: number;
}

export interface CategorySummary {
  id: string;
  name: string;
  count: number;
  description?: string;
}

export interface CatalogSnapshot {
  cacheVersion?: number;
  updatedAt: number;
  source: string;
  stale: boolean;
  channels: Channel[];
  countries: CountrySummary[];
  categories: CategorySummary[];
  languages: string[];
}

export interface CatalogProvider {
  readonly name: string;
  fetchCatalog(previousChannelIds?: Set<string>): Promise<CatalogSnapshot>;
}
