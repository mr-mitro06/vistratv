import compression from 'compression';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FreeTVGardenProvider } from './providers/FreeTVGardenProvider.ts';
import { createChannelsRouter } from './routes/channels.ts';
import { createHealthRouter } from './routes/health.ts';
import { createRemoteRouter } from './routes/remote.ts';
import { CacheService } from './services/CacheService.ts';
import { ChannelService } from './services/ChannelService.ts';
import { RemoteService } from './services/RemoteService.ts';

function resolveProjectRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = resolveProjectRoot(__dirname);
const dataDir = path.join(rootDir, 'data');
const clientDistDir = path.join(rootDir, 'dist', 'client');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use(express.json({ limit: '256kb' }));

  // Basic local security headers without breaking external stream / HLS playback
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const provider = new FreeTVGardenProvider();
  const cache = new CacheService(dataDir);
  const channelService = new ChannelService(provider, cache);
  const remoteService = new RemoteService();
  await channelService.init();

  app.use('/api/health', createHealthRouter(channelService));
  app.use('/api/remote', createRemoteRouter(remoteService, PORT));
  app.use('/api', createChannelsRouter(channelService));

  // Serve built frontend in production / start.bat mode
  if (fs.existsSync(clientDistDir)) {
    const indexHtmlPath = path.join(clientDistDir, 'index.html');
    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    app.get('/sw.js', (_req, res, next) => {
      const swPath = path.join(clientDistDir, 'sw.js');
      if (!fs.existsSync(swPath)) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(swPath);
    });

    app.get('/manifest.webmanifest', (_req, res, next) => {
      const mfPath = path.join(clientDistDir, 'manifest.webmanifest');
      if (!fs.existsSync(mfPath)) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(mfPath);
    });

    app.get('/channel/:id', async (req, res, next) => {
      try {
        await channelService.ensureLoaded();
        const id = decodeURIComponent(req.params.id || '');
        const channel = channelService.getChannelById(id);
        if (!channel || !fs.existsSync(indexHtmlPath)) {
          next();
          return;
        }
        const encId = encodeURIComponent(channel.id);
        const safeName = escapeHtml(channel.name);
        let html = fs.readFileSync(indexHtmlPath, 'utf8');
        html = html
          .replace(/<title>.*?<\/title>/i, `<title>${safeName} — VISTRA TV</title>`)
          .replace(
            /<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/i,
            `<meta name="apple-mobile-web-app-title" content="${safeName}" />`
          )
          .replace(
            /<link rel="manifest" href="[^"]*"\s*\/?>/i,
            `<link rel="manifest" href="/api/channels/${encId}/manifest.webmanifest" />`
          )
          .replace(
            /<link rel="apple-touch-icon"[^>]*\/?>/i,
            `<link rel="apple-touch-icon" sizes="180x180" href="/api/channels/${encId}/icon.png?size=180" />`
          )
          .replace(
            /<link rel="icon" type="image\/png"[^>]*\/?>/i,
            `<link rel="icon" type="image/png" sizes="192x192" href="/api/channels/${encId}/icon.png?size=192" />`
          );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(html);
      } catch {
        next();
      }
    });

    app.use(express.static(clientDistDir, { maxAge: '1h', index: false }));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(PORT, HOST, () => {
    const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
    console.log(`VISTRA TV server listening at http://${displayHost}:${PORT}`);
  });

  const shutdown = () => {
    channelService.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start VISTRA TV server:', err);
  process.exit(1);
});
