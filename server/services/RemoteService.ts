import type { Response } from 'express';
import os from 'node:os';

export type RemoteAction =
  | 'scroll'
  | 'dpad'
  | 'play_channel'
  | 'player_action'
  | 'navigate'
  | 'set_volume'
  | 'set_stream_mode'
  | 'set_source'
  | 'search_query';

export interface RemoteCommandPayload {
  room: string;
  action: RemoteAction;
  payload?: Record<string, unknown>;
  timestamp: number;
}

export interface TVStatusState {
  page: string;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  streamMode: string;
  activeSourceIdx: number;
  sourcesCount: number;
  hudVisible: boolean;
  channel: {
    id: string;
    name: string;
    category: string;
    country: string;
    countryCode: string;
    quality?: string;
  } | null;
  updatedAt: number;
}

interface RoomSession {
  tvClients: Set<Response>;
  remoteClients: Set<Response>;
  state: TVStatusState | null;
  lastActivity: number;
}

const ALLOWED_ACTIONS = new Set<RemoteAction>([
  'scroll',
  'dpad',
  'play_channel',
  'player_action',
  'navigate',
  'set_volume',
  'set_stream_mode',
  'set_source',
  'search_query'
]);

export function getLanIpAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const preferred: string[] = [];
  const other: string[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    const isVirtual = /virtual|vmware|vbox|hyper-v|wsl|docker|loopback/i.test(name);
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (!isVirtual && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(addr.address)) {
        preferred.push(addr.address);
      } else if (!isVirtual) {
        other.push(addr.address);
      }
    }
  }
  return Array.from(new Set([...preferred, ...other]));
}

export class RemoteService {
  private readonly rooms = new Map<string, RoomSession>();

  private getOrCreateRoom(rawRoom: string): RoomSession | null {
    const room = rawRoom.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(room)) return null;
    let session = this.rooms.get(room);
    if (!session) {
      session = {
        tvClients: new Set(),
        remoteClients: new Set(),
        state: null,
        lastActivity: Date.now()
      };
      this.rooms.set(room, session);
    }
    session.lastActivity = Date.now();
    return session;
  }

  private sendSse(res: Response, event: string, data: unknown): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  subscribeTv(rawRoom: string, res: Response): boolean {
    const session = this.getOrCreateRoom(rawRoom);
    if (!session) return false;
    session.tvClients.add(res);
    this.sendSse(res, 'connected', {
      room: rawRoom.toUpperCase(),
      remoteCount: session.remoteClients.size
    });
    res.on('close', () => {
      session.tvClients.delete(res);
    });
    return true;
  }

  subscribeRemote(rawRoom: string, res: Response): boolean {
    const session = this.getOrCreateRoom(rawRoom);
    if (!session) return false;
    session.remoteClients.add(res);
    this.sendSse(res, 'connected', {
      room: rawRoom.toUpperCase(),
      tvConnected: session.tvClients.size > 0,
      state: session.state
    });
    for (const tv of session.tvClients) {
      this.sendSse(tv, 'remote_count', { remoteCount: session.remoteClients.size });
    }
    res.on('close', () => {
      session.remoteClients.delete(res);
      for (const tv of session.tvClients) {
        this.sendSse(tv, 'remote_count', { remoteCount: session.remoteClients.size });
      }
    });
    return true;
  }

  dispatchCommand(
    rawRoom: string,
    action: string,
    payload?: Record<string, unknown>
  ): { ok: boolean; delivered: number } {
    if (!ALLOWED_ACTIONS.has(action as RemoteAction)) {
      return { ok: false, delivered: 0 };
    }
    const session = this.getOrCreateRoom(rawRoom);
    if (!session) return { ok: false, delivered: 0 };

    const msg: RemoteCommandPayload = {
      room: rawRoom.toUpperCase(),
      action: action as RemoteAction,
      payload: payload || {},
      timestamp: Date.now()
    };

    for (const tv of session.tvClients) {
      this.sendSse(tv, 'command', msg);
    }
    return { ok: true, delivered: session.tvClients.size };
  }

  updateTvState(rawRoom: string, state: TVStatusState): boolean {
    const session = this.getOrCreateRoom(rawRoom);
    if (!session) return false;
    session.state = { ...state, updatedAt: Date.now() };
    for (const remote of session.remoteClients) {
      this.sendSse(remote, 'state', session.state);
    }
    return true;
  }

  getRoomInfo(rawRoom: string, port: number) {
    const clean = rawRoom.trim().toUpperCase();
    const session = /^[A-Z0-9]{4,8}$/.test(clean) ? this.rooms.get(clean) : undefined;
    const ips = getLanIpAddresses();
    const lanUrls = ips.map((ip) => `http://${ip}:${port}/?remote=${clean}`);
    return {
      room: clean,
      lanIps: ips,
      lanUrls,
      tvConnected: (session?.tvClients.size || 0) > 0,
      remoteCount: session?.remoteClients.size || 0,
      state: session?.state || null
    };
  }
}
