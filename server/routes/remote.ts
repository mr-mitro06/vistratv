import { Router } from 'express';
import type { RemoteService, TVStatusState } from '../services/RemoteService.ts';

export function createRemoteRouter(remoteService: RemoteService, port: number): Router {
  const router = Router();

  router.get('/info', (req, res) => {
    const room = typeof req.query.room === 'string' ? req.query.room : 'VISTRA';
    res.json(remoteService.getRoomInfo(room, port));
  });

  router.get('/events', (req, res) => {
    const room = typeof req.query.room === 'string' ? req.query.room : '';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const ok = remoteService.subscribeTv(room, res);
    if (!ok) {
      res.status(400).end();
      return;
    }

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);
    res.on('close', () => clearInterval(keepAlive));
  });

  router.get('/remote-events', (req, res) => {
    const room = typeof req.query.room === 'string' ? req.query.room : '';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const ok = remoteService.subscribeRemote(room, res);
    if (!ok) {
      res.status(400).end();
      return;
    }

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);
    res.on('close', () => clearInterval(keepAlive));
  });

  router.post('/command', (req, res) => {
    const room = typeof req.body?.room === 'string' ? req.body.room : '';
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const payload =
      req.body?.payload && typeof req.body.payload === 'object'
        ? (req.body.payload as Record<string, unknown>)
        : {};
    const result = remoteService.dispatchCommand(room, action, payload);
    if (!result.ok) {
      res.status(400).json({ error: 'Invalid room code or action' });
      return;
    }
    res.json(result);
  });

  router.post('/state', (req, res) => {
    const room = typeof req.body?.room === 'string' ? req.body.room : '';
    const state = req.body?.state as TVStatusState | undefined;
    if (!state || !remoteService.updateTvState(room, state)) {
      res.status(400).json({ error: 'Invalid room or state' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
