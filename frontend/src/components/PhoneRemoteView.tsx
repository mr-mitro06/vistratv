import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Compass,
  Droplets,
  EyeOff,
  Gauge,
  Heart,
  Home,
  Laptop,
  Layers,
  Loader2,
  Maximize,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  Zap
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchChannels, sendRemoteCommand } from '../services/api';
import type { Channel, StreamMode } from '../types/tv';
import { ChannelLogo } from './ChannelLogo';

interface TVRemoteStatusState {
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
  updatedAt?: number;
}

interface PhoneRemoteViewProps {
  initialRoom: string;
  onExitRemoteMode: () => void;
}

type RemoteTab = 'controls' | 'trackpad' | 'channels';

export function PhoneRemoteView({ initialRoom, onExitRemoteMode }: PhoneRemoteViewProps) {
  const [roomInput, setRoomInput] = useState(initialRoom || 'TV01');
  const [activeRoom, setActiveRoom] = useState((initialRoom || 'TV01').toUpperCase());
  const [tvConnected, setTvConnected] = useState(false);
  const [tvState, setTvState] = useState<TVRemoteStatusState | null>(null);
  const [tab, setTab] = useState<RemoteTab>('controls');
  const [lastFeedback, setLastFeedback] = useState<string>('');

  // Quick channel search & cast state
  const [channelQuery, setChannelQuery] = useState('');
  const [channelQuickPreset, setChannelQuickPreset] = useState<'popular' | 'kerala' | 'india' | 'sports' | 'kids'>('popular');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(false);

  // Trackpad pointer state
  const pointerLastRef = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const pendingDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const scrollTimerRef = useRef<number | null>(null);
  const volumeTimerRef = useRef<number | null>(null);

  const flashFeedback = useCallback((msg: string) => {
    setLastFeedback(msg);
  }, []);

  useEffect(() => {
    if (!lastFeedback) return;
    const t = window.setTimeout(() => setLastFeedback(''), 1800);
    return () => window.clearTimeout(t);
  }, [lastFeedback]);

  useEffect(() => {
    const clean = activeRoom.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(clean)) return;

    const es = new EventSource(`/api/remote/remote-events?room=${encodeURIComponent(clean)}`);
    const onConnected = (evt: MessageEvent) => {
      try {
        const parsed = JSON.parse(evt.data) as { tvConnected?: boolean; state?: TVRemoteStatusState | null };
        setTvConnected(Boolean(parsed.tvConnected));
        if (parsed.state) setTvState(parsed.state);
      } catch {
        // Ignore malformed SSE payload
      }
    };
    const onState = (evt: MessageEvent) => {
      try {
        const parsed = JSON.parse(evt.data) as TVRemoteStatusState;
        setTvConnected(true);
        setTvState(parsed);
      } catch {
        // Ignore malformed state update
      }
    };

    es.addEventListener('connected', onConnected);
    es.addEventListener('state', onState);
    es.onerror = () => {
      setTvConnected(false);
    };

    return () => {
      es.removeEventListener('connected', onConnected);
      es.removeEventListener('state', onState);
      es.close();
    };
  }, [activeRoom]);

  // Load channels when Channels tab is active
  useEffect(() => {
    if (tab !== 'channels') return;
    let cancelled = false;
    setLoadingChannels(true);

    const timer = window.setTimeout(() => {
      const q = channelQuery.trim();
      const params: Parameters<typeof fetchChannels>[0] = { limit: 24, sort: 'recommended' };
      if (q) {
        params.q = q;
      } else if (channelQuickPreset === 'kerala') {
        params.kerala = true;
      } else if (channelQuickPreset === 'india') {
        params.country = 'IN';
      } else if (channelQuickPreset === 'sports') {
        params.category = 'sports';
      } else if (channelQuickPreset === 'kids') {
        params.category = 'kids';
      }

      fetchChannels(params)
        .then((res) => {
          if (!cancelled) setChannels(res.channels);
        })
        .catch(() => {
          if (!cancelled) setChannels([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingChannels(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, channelQuery, channelQuickPreset]);

  const dispatch = useCallback(
    async (action: string, payload?: Record<string, unknown>, label?: string) => {
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(10);
        }
        const res = await sendRemoteCommand(activeRoom, action, payload);
        if (label) {
          flashFeedback(res.delivered > 0 ? label : `${label} (waiting for TV)`);
        }
      } catch {
        flashFeedback('Connection lost');
      }
    },
    [activeRoom, flashFeedback]
  );

  const flushTrackpadScroll = useCallback(() => {
    const { dx, dy } = pendingDeltaRef.current;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
      scrollTimerRef.current = null;
      return;
    }
    pendingDeltaRef.current = { dx: 0, dy: 0 };
    scrollTimerRef.current = null;
    void sendRemoteCommand(activeRoom, 'scroll', {
      dx: Math.round(dx * 1.9),
      dy: Math.round(dy * 1.9)
    });
  }, [activeRoom]);

  const handleTrackpadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerLastRef.current = {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false
    };
  };

  const handleTrackpadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointerLastRef.current;
    if (!prev) return;
    const stepX = prev.x - e.clientX;
    const stepY = prev.y - e.clientY;
    if (Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > 7) {
      prev.moved = true;
    }
    prev.x = e.clientX;
    prev.y = e.clientY;

    pendingDeltaRef.current.dx += stepX;
    pendingDeltaRef.current.dy += stepY;
    if (!scrollTimerRef.current) {
      scrollTimerRef.current = window.setTimeout(flushTrackpadScroll, 48);
    }
  };

  const handleTrackpadPointerUp = () => {
    const prev = pointerLastRef.current;
    pointerLastRef.current = null;
    if (prev && !prev.moved) {
      void dispatch('dpad', { key: 'enter' }, 'Selected item');
    } else if (scrollTimerRef.current) {
      window.clearTimeout(scrollTimerRef.current);
      flushTrackpadScroll();
    }
  };

  const handleVolumeChange = (nextPct: number) => {
    const vol = Math.min(1, Math.max(0, nextPct / 100));
    setTvState((prev) => (prev ? { ...prev, volume: vol, muted: false } : prev));
    if (volumeTimerRef.current) window.clearTimeout(volumeTimerRef.current);
    volumeTimerRef.current = window.setTimeout(() => {
      void sendRemoteCommand(activeRoom, 'set_volume', { volume: vol });
    }, 65);
  };

  const handleApplyRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (cleaned.length >= 4) {
      setRoomInput(cleaned);
      setActiveRoom(cleaned);
      flashFeedback(`Paired room ${cleaned}`);
    }
  };

  const currentVolumePct = Math.round((tvState?.volume ?? 0.8) * 100);
  const currentMode = (tvState?.streamMode as StreamMode) || 'booster';

  return (
    <div className="min-h-screen bg-[#07080B] text-white flex flex-col items-center px-3 py-4 sm:py-6">
      <div className="w-full max-w-md liquid-glass-shell rounded-[28px] p-4 sm:p-5 space-y-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white text-black flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(255,255,255,0.2)]">
              <Tv className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight truncate">VISTRA Remote</h1>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    tvConnected
                      ? 'bg-white/15 border-white/25 text-white'
                      : 'bg-white/5 border-white/10 text-white/55'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      tvConnected ? 'bg-white shadow-[0_0_6px_white]' : 'bg-white/35'
                    }`}
                  />
                  {tvConnected ? 'TV Live' : 'Waiting'}
                </span>
              </div>
              <p className="text-[11px] text-white/55 truncate">
                {lastFeedback || `Room ${activeRoom} · Wi-Fi Control`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitRemoteMode}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] text-[11px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Laptop className="w-3.5 h-3.5" />
            TV View
          </button>
        </div>

        {/* Room pairing quick form */}
        <form
          onSubmit={handleApplyRoom}
          className="flex items-center gap-2 p-1.5 rounded-2xl bg-black/40 border border-white/[0.1]"
        >
          <div className="pl-2.5 flex items-center gap-1.5 text-white/50">
            <Wifi className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">Room</span>
          </div>
          <input
            type="text"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            maxLength={8}
            placeholder="TV01"
            aria-label="TV pairing code"
            className="flex-1 min-w-0 bg-transparent text-xs font-mono font-semibold tracking-widest text-white px-2 py-1 focus:outline-none uppercase"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors"
          >
            Connect
          </button>
        </form>

        {/* Live TV Status Card */}
        <div className="liquid-glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
              {tvState?.channel ? 'Playing on Windows TV' : 'Windows TV Screen'}
            </p>
            <p className="text-sm font-semibold text-white truncate mt-0.5">
              {tvState?.channel?.name || `Page: ${tvState?.page || 'home'}`}
            </p>
            <p className="text-[11px] text-white/55 truncate mt-0.5">
              {tvState?.channel
                ? `${tvState.channel.country} · ${tvState.channel.category}${
                    tvState.sourcesCount > 1
                      ? ` · Source ${tvState.activeSourceIdx + 1}/${tvState.sourcesCount}`
                      : ''
                  }`
                : 'Use controls, trackpad or Channels tab below'}
            </p>
          </div>
          {tvState?.channel && (
            <button
              type="button"
              onClick={() => dispatch('player_action', { action: 'play_pause' }, 'Play / Pause')}
              aria-label="Play or Pause TV"
              className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              {tvState.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
          )}
        </div>

        {/* Mode Segmented Capsule */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-black/60 border border-white/[0.1]">
          {[
            { id: 'controls' as const, label: 'Remote', icon: SlidersHorizontal },
            { id: 'trackpad' as const, label: 'Trackpad', icon: MousePointerClick },
            { id: 'channels' as const, label: 'Channels', icon: Tv }
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-2 px-2 rounded-full text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all ${
                  active
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Remote & D-Pad */}
        {tab === 'controls' && (
          <div className="space-y-4">
            {/* D-Pad Navigation */}
            <div className="liquid-glass-card rounded-[26px] p-4 flex flex-col items-center gap-3">
              <div className="w-full flex items-center justify-between text-[11px] text-white/55 px-1">
                <span>D-Pad & Screen Navigation</span>
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'home' }, 'Home')}
                  className="inline-flex items-center gap-1 text-white/80 hover:text-white"
                >
                  <Home className="w-3.5 h-3.5" />
                  Home
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 w-52">
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'back' }, 'Back')}
                  aria-label="Back"
                  className="h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center active:scale-95 transition"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'up' }, 'Up')}
                  aria-label="D-Pad Up"
                  className="h-12 rounded-2xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] flex items-center justify-center active:scale-95 transition"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'toggle_hud' }, 'Toggle Menu')}
                  aria-label="Toggle Player Menu"
                  title="Show / Hide Player Menu"
                  className="h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center active:scale-95 transition"
                >
                  <EyeOff className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'left' }, 'Left')}
                  aria-label="D-Pad Left"
                  className="h-12 rounded-2xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] flex items-center justify-center active:scale-95 transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'enter' }, 'Select')}
                  aria-label="OK / Select"
                  className="h-12 rounded-2xl bg-white text-black font-semibold text-xs flex items-center justify-center gap-1 active:scale-95 transition shadow-[0_6px_18px_rgba(255,255,255,0.22)]"
                >
                  <CircleDot className="w-4 h-4" />
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'right' }, 'Right')}
                  aria-label="D-Pad Right"
                  className="h-12 rounded-2xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] flex items-center justify-center active:scale-95 transition"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => dispatch('scroll', { dx: 0, dy: -360 }, 'Scroll Up')}
                  aria-label="Scroll Page Up"
                  className="h-11 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.09] text-[11px] text-white/75 flex items-center justify-center active:scale-95 transition"
                >
                  Pg Up
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('dpad', { key: 'down' }, 'Down')}
                  aria-label="D-Pad Down"
                  className="h-12 rounded-2xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] flex items-center justify-center active:scale-95 transition"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('scroll', { dx: 0, dy: 360 }, 'Scroll Down')}
                  aria-label="Scroll Page Down"
                  className="h-11 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.09] text-[11px] text-white/75 flex items-center justify-center active:scale-95 transition"
                >
                  Pg Dn
                </button>
              </div>
            </div>

            {/* Playback & Source Controls */}
            <div className="liquid-glass-card rounded-2xl p-3.5 space-y-3">
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'prev_channel' }, 'Previous Channel')}
                  className="py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/[0.1] flex flex-col items-center gap-1 text-[10px] text-white/80 active:scale-95 transition"
                >
                  <SkipBack className="w-4 h-4" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'play_pause' }, 'Play / Pause')}
                  className="py-2.5 rounded-xl bg-white text-black flex flex-col items-center gap-1 text-[10px] font-semibold active:scale-95 transition"
                >
                  {tvState?.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {tvState?.isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'next_channel' }, 'Next Channel')}
                  className="py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/[0.1] flex flex-col items-center gap-1 text-[10px] text-white/80 active:scale-95 transition"
                >
                  <SkipForward className="w-4 h-4" />
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'next_source' }, 'Switched Source')}
                  className="py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/[0.1] flex flex-col items-center gap-1 text-[10px] text-white/80 active:scale-95 transition"
                >
                  <Layers className="w-4 h-4" />
                  Source
                </button>
              </div>

              {/* Volume row */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'mute_toggle' }, 'Mute Toggle')}
                  aria-label="Toggle Mute"
                  className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.12] flex items-center justify-center shrink-0"
                >
                  {tvState?.muted || currentVolumePct === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : currentVolumePct < 50 ? (
                    <Volume1 className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={tvState?.muted ? 0 : currentVolumePct}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="TV Volume"
                  className="flex-1 accent-white h-1.5 bg-white/15 rounded-full cursor-pointer"
                />
                <span className="text-[11px] font-mono text-white/65 w-9 text-right">
                  {tvState?.muted ? '0%' : `${currentVolumePct}%`}
                </span>
              </div>

              {/* Stream mode & quick display actions */}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {[
                  { id: 'booster' as const, label: 'Booster', icon: Zap },
                  { id: 'balanced' as const, label: 'Balanced', icon: Gauge },
                  { id: 'low_data' as const, label: '2 Mbps', icon: Droplets }
                ].map((m) => {
                  const Icon = m.icon;
                  const active = currentMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => dispatch('set_stream_mode', { mode: m.id }, `Mode: ${m.label}`)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-medium inline-flex items-center justify-center gap-1 border transition-colors ${
                        active
                          ? 'bg-white text-black border-white font-semibold'
                          : 'bg-white/[0.05] text-white/75 border-white/[0.1] hover:bg-white/[0.12]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'fullscreen' }, 'Fullscreen')}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] inline-flex items-center justify-center gap-1.5"
                >
                  <Maximize className="w-3.5 h-3.5" />
                  Fullscreen
                </button>
                <button
                  type="button"
                  onClick={() => dispatch('player_action', { action: 'retry' }, 'Retry Stream')}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Stream
                </button>
              </div>
            </div>

            {/* Quick Section Shortcuts */}
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { page: 'home', label: 'Home', icon: Home },
                { page: 'live', label: 'Live TV', icon: Tv },
                { page: 'sports', label: 'Sports', icon: Sparkles },
                { page: 'favorites', label: 'Saved', icon: Heart }
              ].map((nav) => {
                const Icon = nav.icon;
                return (
                  <button
                    key={nav.page}
                    type="button"
                    onClick={() => dispatch('navigate', { page: nav.page }, nav.label)}
                    className="py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.09] text-[11px] text-white/80 inline-flex flex-col items-center gap-1"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {nav.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Touch Trackpad */}
        {tab === 'trackpad' && (
          <div className="space-y-3">
            <div
              onPointerDown={handleTrackpadPointerDown}
              onPointerMove={handleTrackpadPointerMove}
              onPointerUp={handleTrackpadPointerUp}
              onPointerCancel={() => {
                pointerLastRef.current = null;
              }}
              className="touch-none select-none h-72 rounded-[26px] liquid-glass-elevated border border-white/[0.16] flex flex-col items-center justify-center text-center p-6 active:border-white/35 transition-colors cursor-grab active:cursor-grabbing"
            >
              <Compass className="w-8 h-8 text-white/50 mb-3" />
              <p className="text-sm font-semibold text-white">Swipe to Scroll Windows TV</p>
              <p className="text-xs text-white/50 mt-1 max-w-[220px]">
                Drag vertically or horizontally across this glass pad. Tap once to select focused item.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => dispatch('scroll', { dx: 0, dy: -480 }, 'Scrolled Up')}
                className="py-2.5 rounded-xl bg-white/[0.07] border border-white/[0.1] text-xs font-medium"
              >
                Scroll Up
              </button>
              <button
                type="button"
                onClick={() => dispatch('dpad', { key: 'back' }, 'Back')}
                className="py-2.5 rounded-xl bg-white/[0.07] border border-white/[0.1] text-xs font-medium"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={() => dispatch('scroll', { dx: 0, dy: 480 }, 'Scrolled Down')}
                className="py-2.5 rounded-xl bg-white/[0.07] border border-white/[0.1] text-xs font-medium"
              >
                Scroll Down
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Channel Search & Cast to TV */}
        {tab === 'channels' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={channelQuery}
                  onChange={(e) => setChannelQuery(e.target.value)}
                  placeholder="Search channels to cast to TV…"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black/45 border border-white/[0.12] text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-white/35"
                />
              </div>
              {channelQuery.trim() && (
                <button
                  type="button"
                  onClick={() => dispatch('search_query', { q: channelQuery.trim() }, 'Searched on TV')}
                  className="px-3 py-2.5 rounded-xl bg-white/[0.12] border border-white/[0.16] text-xs font-medium shrink-0"
                >
                  TV Search
                </button>
              )}
            </div>

            {!channelQuery.trim() && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { id: 'popular' as const, label: 'Popular' },
                  { id: 'kerala' as const, label: 'Kerala' },
                  { id: 'india' as const, label: 'India' },
                  { id: 'sports' as const, label: 'Sports' },
                  { id: 'kids' as const, label: 'Kids' }
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setChannelQuickPreset(chip.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors ${
                      channelQuickPreset === chip.id
                        ? 'bg-white text-black border-white font-semibold'
                        : 'bg-white/[0.06] text-white/75 border-white/[0.1]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
              {loadingChannels ? (
                <div className="py-10 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-white/60" />
                </div>
              ) : channels.length === 0 ? (
                <p className="py-8 text-center text-xs text-white/50">No working channels matched.</p>
              ) : (
                channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() =>
                      dispatch('play_channel', { channelId: ch.id }, `Playing ${ch.name}`)
                    }
                    className="w-full p-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.09] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChannelLogo
                        channel={ch}
                        size="sm"
                        className="w-8 h-8 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{ch.name}</p>
                        <p className="text-[10px] text-white/50 truncate">
                          {ch.country} · {ch.category}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white text-black text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                      <Play className="w-2.5 h-2.5 fill-current" />
                      Play
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
