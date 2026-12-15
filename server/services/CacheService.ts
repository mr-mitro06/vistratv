import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CatalogSnapshot } from '../types.ts';

interface AssetCacheEntry {
  buffer: Buffer;
  contentType: string;
}

interface LogoCacheMeta {
  contentType: string;
  cachedAt: number;
}

export class CacheService {
  private readonly cacheDir: string;
  private readonly logoDir: string;
  private readonly flagDir: string;
  private readonly squareIconDir: string;
  private readonly catalogFile: string;
  private readonly negativeLogoTtlMs = 15 * 60 * 1000;
  private readonly assetTtlMs = 7 * 24 * 60 * 60 * 1000;
  private readonly failedLogos = new Map<string, number>();
  private readonly memoryLogos = new Map<string, AssetCacheEntry>();
  private readonly memoryFlags = new Map<string, AssetCacheEntry>();
  private readonly maxMemoryLogos = 450;

  constructor(baseDir: string = path.resolve(process.cwd(), 'data')) {
    this.cacheDir = baseDir;
    this.logoDir = path.join(baseDir, 'logos');
    this.flagDir = path.join(baseDir, 'flags');
    this.squareIconDir = path.join(baseDir, 'square-icons');
    this.catalogFile = path.join(baseDir, 'channels-cache.json');
  }

  private async ensureDirs(): Promise<void> {
    await Promise.all([
      fs.mkdir(this.logoDir, { recursive: true }),
      fs.mkdir(this.flagDir, { recursive: true }),
      fs.mkdir(this.squareIconDir, { recursive: true })
    ]);
  }

  private rememberLogo(key: string, entry: AssetCacheEntry): void {
    if (this.memoryLogos.has(key)) this.memoryLogos.delete(key);
    this.memoryLogos.set(key, entry);
    if (this.memoryLogos.size > this.maxMemoryLogos) {
      const oldest = this.memoryLogos.keys().next().value;
      if (oldest) this.memoryLogos.delete(oldest);
    }
  }

  async readCatalog(): Promise<CatalogSnapshot | null> {
    try {
      const raw = await fs.readFile(this.catalogFile, 'utf8');
      const parsed = JSON.parse(raw) as CatalogSnapshot;
      if (!parsed || !Array.isArray(parsed.channels)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async writeCatalog(snapshot: CatalogSnapshot): Promise<void> {
    await this.ensureDirs();
    const tmpFile = `${this.catalogFile}.${process.pid}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(snapshot), 'utf8');
    await fs.rename(tmpFile, this.catalogFile);
  }

  private getLogoKey(channelId: string): string {
    return crypto.createHash('sha256').update(channelId).digest('hex');
  }

  isLogoTemporarilyFailed(channelId: string): boolean {
    const failedAt = this.failedLogos.get(channelId);
    if (!failedAt) return false;
    if (Date.now() - failedAt > this.negativeLogoTtlMs) {
      this.failedLogos.delete(channelId);
      return false;
    }
    return true;
  }

  markLogoFailed(channelId: string): void {
    this.failedLogos.set(channelId, Date.now());
  }

  async readLogo(channelId: string): Promise<AssetCacheEntry | null> {
    const key = this.getLogoKey(channelId);
    const mem = this.memoryLogos.get(key);
    if (mem) {
      this.rememberLogo(key, mem);
      return mem;
    }

    const metaPath = path.join(this.logoDir, `${key}.json`);
    const binPath = path.join(this.logoDir, `${key}.bin`);
    try {
      const [metaRaw, buffer] = await Promise.all([
        fs.readFile(metaPath, 'utf8'),
        fs.readFile(binPath)
      ]);
      const meta = JSON.parse(metaRaw) as LogoCacheMeta;
      if (!meta.contentType || Date.now() - meta.cachedAt > this.assetTtlMs) {
        return null;
      }
      const entry = { buffer, contentType: meta.contentType };
      this.rememberLogo(key, entry);
      return entry;
    } catch {
      return null;
    }
  }

  async writeLogo(channelId: string, buffer: Buffer, contentType: string): Promise<void> {
    await this.ensureDirs();
    const key = this.getLogoKey(channelId);
    const metaPath = path.join(this.logoDir, `${key}.json`);
    const binPath = path.join(this.logoDir, `${key}.bin`);
    const meta: LogoCacheMeta = { contentType, cachedAt: Date.now() };
    this.rememberLogo(key, { buffer, contentType });
    await Promise.all([
      fs.writeFile(binPath, buffer),
      fs.writeFile(metaPath, JSON.stringify(meta), 'utf8')
    ]);
  }

  async readFlag(code: string): Promise<AssetCacheEntry | null> {
    const clean = code.toLowerCase();
    const mem = this.memoryFlags.get(clean);
    if (mem) return mem;

    const binPath = path.join(this.flagDir, `${clean}.png`);
    try {
      const stat = await fs.stat(binPath);
      if (Date.now() - stat.mtimeMs > this.assetTtlMs) return null;
      const buffer = await fs.readFile(binPath);
      const entry = { buffer, contentType: 'image/png' };
      this.memoryFlags.set(clean, entry);
      return entry;
    } catch {
      return null;
    }
  }

  async writeFlag(code: string, buffer: Buffer, contentType = 'image/png'): Promise<void> {
    await this.ensureDirs();
    const clean = code.toLowerCase();
    const binPath = path.join(this.flagDir, `${clean}.png`);
    this.memoryFlags.set(clean, { buffer, contentType });
    await fs.writeFile(binPath, buffer);
  }

  async readSquareIcon(channelId: string, size: number): Promise<Buffer | null> {
    const key = `${this.getLogoKey(channelId)}-${size}`;
    const binPath = path.join(this.squareIconDir, `${key}.png`);
    try {
      const stat = await fs.stat(binPath);
      if (Date.now() - stat.mtimeMs > this.assetTtlMs) return null;
      return await fs.readFile(binPath);
    } catch {
      return null;
    }
  }

  async writeSquareIcon(channelId: string, size: number, buffer: Buffer): Promise<void> {
    await this.ensureDirs();
    const key = `${this.getLogoKey(channelId)}-${size}`;
    const binPath = path.join(this.squareIconDir, `${key}.png`);
    await fs.writeFile(binPath, buffer);
  }

  async clearAll(): Promise<void> {
    this.failedLogos.clear();
    this.memoryLogos.clear();
    this.memoryFlags.clear();
    await fs.rm(this.catalogFile, { force: true });
    await fs.rm(this.logoDir, { recursive: true, force: true });
    await fs.rm(this.flagDir, { recursive: true, force: true });
    await fs.rm(this.squareIconDir, { recursive: true, force: true });
  }
}
