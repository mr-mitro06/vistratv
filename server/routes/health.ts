import { Router } from 'express';
import type { ChannelService } from '../services/ChannelService.ts';

export function createHealthRouter(channelService: ChannelService): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const status = channelService.getStatus();
    res.json({
      ok: true,
      app: 'VISTRA TV',
      version: '1.0.0',
      ...status
    });
  });

  return router;
}
