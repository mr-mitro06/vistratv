import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Channel } from '../types.ts';

const RAW_BASE = 'https://raw.githubusercontent.com/tv-logo/tv-logos/main/';

let cachedIndex: Record<string, string> | null = null;

function resolveIndexPath(): string | null {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), 'server', 'data', 'tv-logos.json'),
    path.resolve(__dirname, '../data/tv-logos.json'),
    path.resolve(__dirname, '../../server/data/tv-logos.json')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function loadIndex(): Record<string, string> {
  if (cachedIndex) return cachedIndex;
  const filePath = resolveIndexPath();
  if (!filePath) {
    cachedIndex = {};
    return cachedIndex;
  }
  try {
    cachedIndex = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
  } catch {
    cachedIndex = {};
  }
  return cachedIndex;
}

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.(in|us|uk|gb|tv)$/i, '')
    .replace(/\b(hd|sd|fhd|uhd|4k|tv|channel|live|india)\b/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

function rawSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[a-z]{2}$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Resolves fallback/high-res PNG logos from the bundled tv-logo/tv-logos index.
 */
export function findTvLogoCandidates(
  channel: Pick<Channel, 'id' | 'name' | 'countryCode' | 'altNames'>
): string[] {
  const index = loadIndex();
  const cc = (channel.countryCode || '').toLowerCase();
  const names = [channel.name, channel.id.split('.')[0], ...(channel.altNames || [])].filter(Boolean);
  const keys: string[] = [];

  for (const raw of names) {
    const exact = rawSlug(raw);
    const trimmed = slugifyName(raw);
    if (cc && exact) keys.push(`${cc}:${exact}`);
    if (cc && trimmed && trimmed !== exact) keys.push(`${cc}:${trimmed}`);
    if (exact) keys.push(exact);
    if (trimmed && trimmed !== exact) keys.push(trimmed);
  }

  const urls: string[] = [];
  for (const key of keys) {
    const rel = index[key];
    if (!rel) continue;
    const url = `${RAW_BASE}${rel}`;
    if (!urls.includes(url)) urls.push(url);
    if (urls.length >= 2) break;
  }
  return urls;
}
