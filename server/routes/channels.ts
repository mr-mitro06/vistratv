import { Router } from 'express';
import type { ChannelService } from '../services/ChannelService.ts';

export function createChannelsRouter(channelService: ChannelService): Router {
  const router = Router();

  router.get('/home', async (req, res) => {
    try {
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (acceptEnc.includes('gzip')) {
        const gz = await channelService.getHomeFeedGzip();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.send(gz);
        return;
      }
      const feed = await channelService.getHomeFeed();
      res.json(feed);
    } catch (err) {
      res.status(503).json({
        error: 'Channel directory unavailable',
        message: err instanceof Error ? err.message : 'Unable to load channels'
      });
    }
  });

  router.get('/channels/filters', async (_req, res) => {
    try {
      const filters = await channelService.getFilters();
      res.json(filters);
    } catch (err) {
      res.status(503).json({
        error: 'Filters unavailable',
        message: err instanceof Error ? err.message : 'Unable to load filters'
      });
    }
  });

  router.get('/channels', async (req, res) => {
    try {
      const rawLimit = req.query.limit;
      const isUnfilteredAll =
        rawLimit === 'all' &&
        !req.query.q &&
        !req.query.country &&
        !req.query.category &&
        !req.query.language &&
        req.query.kerala !== 'true' &&
        (!req.query.sort || req.query.sort === 'recommended') &&
        (!req.query.page || req.query.page === '1');

      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (isUnfilteredAll && acceptEnc.includes('gzip')) {
        const gz = await channelService.getAllChannelsGzip();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.send(gz);
        return;
      }

      const limit = rawLimit === 'all' ? 30000 : Number(rawLimit || 200);
      const page = Number(req.query.page || 1);
      const result = await channelService.queryChannels({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        language: typeof req.query.language === 'string' ? req.query.language : undefined,
        kerala: req.query.kerala === 'true',
        verifiedOnly: req.query.verifiedOnly === 'true',
        hideDead: req.query.hideDead !== 'false',
        sort:
          req.query.sort === 'name' || req.query.sort === 'country'
            ? req.query.sort
            : 'recommended',
        page: Number.isFinite(page) ? page : 1,
        limit: Number.isFinite(limit) ? limit : 200
      });
      res.json(result);
    } catch (err) {
      res.status(503).json({
        error: 'Channel list unavailable',
        message: err instanceof Error ? err.message : 'Unable to load channels'
      });
    }
  });

  router.post('/channels/batch', async (req, res) => {
    try {
      await channelService.ensureLoaded();
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string').slice(0, 500)
        : [];
      res.json({ channels: channelService.getChannelsByIds(ids) });
    } catch (err) {
      res.status(503).json({
        error: 'Channel directory unavailable',
        message: err instanceof Error ? err.message : 'Unable to resolve channels'
      });
    }
  });

  router.post('/channels/refresh', async (_req, res) => {
    try {
      const snapshot = await channelService.refreshCatalog(true);
      res.json({
        ok: true,
        updatedAt: snapshot.updatedAt,
        channelCount: snapshot.channels.length,
        stale: snapshot.stale,
        status: channelService.getStatus()
      });
    } catch (err) {
      res.status(503).json({
        error: 'Refresh failed',
        message: err instanceof Error ? err.message : 'Unable to refresh catalog'
      });
    }
  });

  router.post('/cache/clear', async (_req, res) => {
    try {
      await channelService.clearCache();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: 'Failed to clear cache',
        message: err instanceof Error ? err.message : 'Cache clear failed'
      });
    }
  });

  // Custom API / M3U Source Manager + Channel Duplication + Health Report
  router.get('/sources', (_req, res) => {
    res.json({
      sources: channelService.customSources.getSources(),
      manualChannels: channelService.customSources.getManualChannels()
    });
  });

  router.post('/sources', async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      const type = req.body?.type === 'json' ? 'json' : 'm3u';
      const source = await channelService.customSources.addSource({ name, url, type });
      await channelService.reloadCustomSources();
      res.json({ ok: true, source, sources: channelService.customSources.getSources() });
    } catch (err) {
      res.status(400).json({
        error: 'Invalid source URL',
        message: err instanceof Error ? err.message : 'Unable to add custom source'
      });
    }
  });

  router.delete('/sources/:id', async (req, res) => {
    await channelService.customSources.removeSource(req.params.id);
    await channelService.reloadCustomSources();
    res.json({ ok: true, sources: channelService.customSources.getSources() });
  });

  router.post('/channels/:id/duplicate', async (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id);
      const customName = typeof req.body?.name === 'string' ? req.body.name : undefined;
      const customStreamUrl =
        typeof req.body?.streamUrl === 'string' ? req.body.streamUrl : undefined;
      const clone = await channelService.duplicateChannel(id, customName, customStreamUrl);
      if (!clone) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      res.json({ ok: true, channel: clone });
    } catch (err) {
      res.status(400).json({
        error: 'Duplicate failed',
        message: err instanceof Error ? err.message : 'Unable to duplicate channel'
      });
    }
  });

  router.post('/channels/report-health', async (req, res) => {
    const id = typeof req.body?.channelId === 'string' ? req.body.channelId : '';
    const ch = channelService.getChannelById(id);
    if (!ch) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    const url = typeof req.body?.url === 'string' ? req.body.url : ch.streamUrl;
    const isKnownStream = ch.streams.some((s) => s.url === url) || ch.streamUrl === url;
    if (!isKnownStream) {
      res.status(400).json({ error: 'Stream URL does not belong to channel' });
      return;
    }
    // Verify server-side so arbitrary client reports cannot poison cache
    const rec = await channelService.streamHealth.checkStreamUrl(url, 2200);
    channelService.invalidateResponseCaches();
    res.json({ ok: true, record: rec });
  });

  router.get('/flags/:code', async (req, res) => {
    try {
      const code = req.params.code;
      const flag = await channelService.getFlag(code);
      if (!flag) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', flag.contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(flag.buffer);
    } catch {
      res.status(404).end();
    }
  });

  router.get('/booster/probe/:id', async (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id);
      const rankedStreams = await channelService.probeChannelStreams(id);
      if (!rankedStreams) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      res.json({ channelId: id, rankedStreams });
    } catch (err) {
      res.status(503).json({
        error: 'Probe failed',
        message: err instanceof Error ? err.message : 'Unable to probe stream edges'
      });
    }
  });

  router.get('/channels/:id/logo', async (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id);
      const logo = await channelService.getLogo(id);
      if (!logo) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', logo.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(logo.buffer);
    } catch {
      res.status(404).end();
    }
  });

  router.get('/channels/:id/icon.png', async (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id);
      const rawSize = Number(req.query.size || 192);
      const png = await channelService.getSquareIcon(id, rawSize);
      if (!png) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(png);
    } catch {
      res.status(404).end();
    }
  });

  router.get('/channels/:id/manifest.webmanifest', async (req, res) => {
    try {
      await channelService.ensureLoaded();
      const id = decodeURIComponent(req.params.id);
      const channel = channelService.getChannelById(id);
      if (!channel) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      const encId = encodeURIComponent(channel.id);
      const shortName =
        channel.name.length <= 24 ? channel.name : channel.name.slice(0, 23).trim();

      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.json({
        id: `/channel/${encId}`,
        name: channel.name,
        short_name: shortName,
        description: `Watch ${channel.name} live on VISTRA TV`,
        start_url: `/channel/${encId}`,
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0d1016',
        theme_color: '#0d1016',
        icons: [
          {
            src: `/api/channels/${encId}/icon.png?size=192`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: `/api/channels/${encId}/icon.png?size=512`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: `/api/channels/${encId}/icon.png?size=512`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      });
    } catch {
      res.status(503).json({ error: 'Manifest unavailable' });
    }
  });

  router.get('/channels/:id', async (req, res) => {
    try {
      await channelService.ensureLoaded();
      const id = decodeURIComponent(req.params.id);
      const channel = channelService.getChannelById(id);
      if (!channel) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      const suggestions = channelService.getSuggestionsForChannel(channel, 8);
      res.json({ channel, suggestions });
    } catch (err) {
      res.status(503).json({
        error: 'Channel lookup failed',
        message: err instanceof Error ? err.message : 'Unable to load channel'
      });
    }
  });

  return router;
}
