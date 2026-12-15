import dns from 'node:dns/promises';
import net from 'node:net';

const PRIVATE_HOST_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa'];

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIPv4(normalized.slice('::ffff:'.length));
  }
  return false;
}

export function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true;
}

export function parseSafePublicHttpUrl(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (!host || host === 'localhost') return null;
    if (PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;
    if (net.isIP(host) && isPrivateIp(host)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function assertSafePublicHost(url: URL): Promise<void> {
  const host = url.hostname;
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Blocked private IP address');
    }
    return;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length) {
    throw new Error('Hostname failed DNS resolution');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Hostname resolved to private address');
    }
  }
}

export async function fetchSafePublicImage(
  rawUrl: string,
  timeoutMs = 7000,
  maxBytes = 2 * 1024 * 1024
): Promise<{ buffer: Buffer; contentType: string }> {
  let currentUrl = parseSafePublicHttpUrl(rawUrl);
  if (!currentUrl) throw new Error('Invalid image URL');

  for (let redirects = 0; redirects < 4; redirects++) {
    await assertSafePublicHost(currentUrl);
    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; VistraTV/1.0; +https://localhost)',
        Accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8'
      }
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect without location');
      const next = parseSafePublicHttpUrl(new URL(location, currentUrl).toString());
      if (!next) throw new Error('Blocked redirect URL');
      currentUrl = next;
      continue;
    }

    if (!response.ok) {
      throw new Error(`Upstream returned ${response.status}`);
    }

    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) {
      throw new Error(`Unexpected content type: ${contentType}`);
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('Image exceeds maximum size');
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error('Empty response body');

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Image exceeds maximum byte limit');
      }
      chunks.push(value);
    }

    return {
      buffer: Buffer.concat(chunks),
      contentType
    };
  }

  throw new Error('Too many redirects');
}
