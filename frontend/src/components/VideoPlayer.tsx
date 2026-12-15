import { AnimatePresence, motion } from 'framer-motion';
import Hls from 'hls.js';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  EyeOff,
  Gauge,
  Heart,
  Layers,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Search,
  Settings,
  SquarePlus,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  fetchChannelDetails,
  fetchChannels,
  probeChannelStreams,
  reportStreamHealth,
  type ProbedStreamResult
} from '../services/api';
import type { Channel, StreamMode, StreamOption } from '../types/tv';
import { getChannelThumbnail } from '../utils/thumbnails';
import { ChannelLogo } from './ChannelLogo';
import { CountryFlag } from './CountryFlag';

interface VideoPlayerProps {
  channel: Channel;
  playlist: Channel[];
  onClose: () => void;
  onSelectChannel: (channel: Channel) => void;
  onPlaybackMetaChange?: (meta: {
    isPlaying: boolean;
    volume: number;
    muted: boolean;
    activeSourceIdx: number;
    sourcesCount: number;
    hudVisible: boolean;
  }) => void;
}

type PlayerStatus = 'loading' | 'playing' | 'paused' | 'error';

interface PlayerErrorInfo {
  title: string;
  detail: string;
  unsupportedFormat?: boolean;
}

interface HlsQualityLevel {
  index: number;
  height: number;
  bitrate: number;
  label: string;
}

function isUnsupportedProtocol(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol !== 'http:' && parsed.protocol !== 'https:';
  } catch {
    return true;
  }
}

function parseQualityHeight(quality?: string | null): number {
  if (!quality) return 720;
  const match = quality.match(/(\d{3,4})/);
  return match ? Number(match[1]) : 720;
}

function orderStreamsForMode(streams: StreamOption[], mode: StreamMode): StreamOption[] {
  if (streams.length <= 1) return streams;
  if (mode === 'low_data') {
    return [...streams].sort((a, b) => parseQualityHeight(a.quality) - parseQualityHeight(b.quality));
  }
  return streams;
}

function findLowInternetLevel(levels: HlsQualityLevel[]): number {
  if (levels.length === 0) return -1;
  const safeLevels = levels.filter((l) => {
    const okBitrate = l.bitrate > 0 ? l.bitrate <= 1_600_000 : true;
    const okHeight = l.height > 0 ? l.height <= 480 : true;
    return okBitrate && okHeight;
  });
  if (safeLevels.length > 0) {
    return safeLevels[safeLevels.length - 1].index;
  }
  return 0;
}

export function VideoPlayer({
  channel,
  playlist,
  onClose,
  onSelectChannel,
  onPlaybackMetaChange
}: VideoPlayerProps) {
  const { settings, updateSettings, isFavorite, toggleFavorite, favorites, history, openAddToHomeScreen } = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);
  const pointerOnHudRef = useRef(false);
  const triedUrlsRef = useRef<Set<string>>(new Set());
  const timeoutTriggeredForRef = useRef<string>('');

  const baseStreams = useMemo<StreamOption[]>(() => {
    const raw: StreamOption[] =
      channel.streams && channel.streams.length > 0
        ? channel.streams
        : [
            {
              url: channel.streamUrl,
              quality: channel.quality || null,
              labels: channel.labels || [],
              format: channel.streamUrl.toLowerCase().includes('.m3u8') ? 'hls' : 'other',
              requiresHeaders: false
            }
          ];
    return orderStreamsForMode(raw, settings.streamMode);
  }, [channel, settings.streamMode]);

  const [boostedStreams, setBoostedStreams] = useState<StreamOption[] | null>(null);
  const [probeMap, setProbeMap] = useState<Map<string, ProbedStreamResult>>(new Map());
  const [probing, setProbing] = useState(false);
  const [streamIdx, setStreamIdx] = useState(0);
  const [retryToken, setRetryToken] = useState(0);
  const [status, setStatus] = useState<PlayerStatus>('loading');
  const [bufferSeconds, setBufferSeconds] = useState(0);
  const [autoSwitchNotice, setAutoSwitchNotice] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<PlayerErrorInfo | null>(null);
  const [volume, setVolume] = useState(settings.defaultVolume);
  const [muted, setMuted] = useState(false);
  const [autoplayMutedHint, setAutoplayMutedHint] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [hudManuallyHidden, setHudManuallyHidden] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'queue' | 'favorites' | 'recent'>('queue');
  const [guideQuery, setGuideQuery] = useState('');
  const [guideRemoteResults, setGuideRemoteResults] = useState<Channel[]>([]);
  const [loadingGuideSearch, setLoadingGuideSearch] = useState(false);
  const [suggestions, setSuggestions] = useState<Channel[]>([]);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeResolution, setActiveResolution] = useState<string | null>(null);

  const streams = boostedStreams || baseStreams;
  const safeStreamIdx = Math.min(streamIdx, Math.max(0, streams.length - 1));
  const currentStream = streams[safeStreamIdx] || streams[0];
  const favored = isFavorite(channel.id);
  const menuOpen = sourceMenuOpen || settingsMenuOpen || guideOpen;
  const timeoutSec = Math.max(15, Math.min(180, settings.streamTimeoutSec || 60));

  const triggerManualRetry = useCallback(() => {
    triedUrlsRef.current.clear();
    timeoutTriggeredForRef.current = '';
    setAutoSwitchNotice(null);
    setRetryToken((t) => t + 1);
  }, []);

  const findNextUntriedSourceIndex = useCallback(
    (excludeIdx: number): number => {
      const currentUrl = streams[excludeIdx]?.url;
      if (currentUrl) triedUrlsRef.current.add(currentUrl);
      for (let offset = 1; offset < streams.length; offset++) {
        const candidateIdx = (excludeIdx + offset) % streams.length;
        const candidateUrl = streams[candidateIdx]?.url;
        if (candidateUrl && !triedUrlsRef.current.has(candidateUrl)) {
          return candidateIdx;
        }
      }
      return -1;
    },
    [streams]
  );

  const hasUntriedSource = useMemo(() => {
    if (streams.length <= 1) return false;
    const currentUrl = streams[safeStreamIdx]?.url;
    return streams.some((s, idx) => idx !== safeStreamIdx && s.url !== currentUrl && !triedUrlsRef.current.has(s.url));
  }, [streams, safeStreamIdx]);

  const clearHideTimer = useCallback(() => {
    if (hideHudTimerRef.current) {
      window.clearTimeout(hideHudTimerRef.current);
      hideHudTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (!settings.autoHideHud || settings.autoHideDelayMs <= 0 || menuOpen || pointerOnHudRef.current) {
      return;
    }
    hideHudTimerRef.current = window.setTimeout(() => {
      if (!pointerOnHudRef.current) {
        setHudVisible(false);
      }
    }, settings.autoHideDelayMs);
  }, [clearHideTimer, settings.autoHideHud, settings.autoHideDelayMs, menuOpen]);

  const pokeHud = useCallback(() => {
    setHudManuallyHidden(false);
    setHudVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  useEffect(() => {
    if (!guideOpen) return;
    const q = guideQuery.trim();
    if (q.length < 2) {
      setGuideRemoteResults([]);
      setLoadingGuideSearch(false);
      return;
    }
    let cancelled = false;
    setLoadingGuideSearch(true);
    const t = window.setTimeout(() => {
      fetchChannels({ q, limit: 24, sort: 'recommended' })
        .then((res) => {
          if (!cancelled) setGuideRemoteResults(res.channels);
        })
        .catch(() => {
          if (!cancelled) setGuideRemoteResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingGuideSearch(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [guideOpen, guideQuery]);

  const guideLocalSource = useMemo(() => {
    const base =
      guideTab === 'favorites'
        ? favorites
        : guideTab === 'recent'
          ? history.map((h) => h.channel)
          : playlist;
    const q = guideQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.nativeName && c.nativeName.toLowerCase().includes(q)) ||
        c.country.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.language.toLowerCase().includes(q)
    );
  }, [guideTab, favorites, history, playlist, guideQuery]);

  const guideChannels = useMemo(() => {
    const q = guideQuery.trim();
    if (q.length < 2) return guideLocalSource;
    const seen = new Set(guideLocalSource.map((c) => c.id));
    return [...guideLocalSource, ...guideRemoteResults.filter((c) => !seen.has(c.id))];
  }, [guideLocalSource, guideRemoteResults, guideQuery]);

  useEffect(() => {
    if (!autoSwitchNotice) return;
    const t = window.setTimeout(() => setAutoSwitchNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [autoSwitchNotice]);

  useEffect(() => {
    if (status !== 'loading') {
      setBufferSeconds(0);
      return;
    }
    setBufferSeconds(0);
    const id = window.setInterval(() => setBufferSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [status, channel.id, safeStreamIdx, retryToken]);

  // Automatic unresponsive stream watchdog: wait configured timeout (default 60s, 1-2 min), then switch source cleanly
  useEffect(() => {
    if (status !== 'loading' || bufferSeconds < timeoutSec) return;
    const attemptKey = `${channel.id}:${safeStreamIdx}:${retryToken}`;
    if (timeoutTriggeredForRef.current === attemptKey) return;
    timeoutTriggeredForRef.current = attemptKey;

    if (currentStream?.url) {
      void reportStreamHealth(channel.id, currentStream.url).catch(() => undefined);
    }

    if (settings.autoFallbackStream) {
      const nextIdx = findNextUntriedSourceIndex(safeStreamIdx);
      if (nextIdx !== -1) {
        setAutoSwitchNotice(
          `Source ${safeStreamIdx + 1} unresponsive (${timeoutSec}s) · Switched to Source ${nextIdx + 1}/${streams.length}`
        );
        setStreamIdx(nextIdx);
        return;
      }
    }

    setStatus('error');
    setErrorInfo({
      title: 'Channel Stream Not Responding',
      detail: `Waited ${timeoutSec}s without receiving playable video from ${channel.name}. Retry or pick another channel below.`
    });
  }, [
    status,
    bufferSeconds,
    timeoutSec,
    channel.id,
    channel.name,
    currentStream?.url,
    safeStreamIdx,
    retryToken,
    settings.autoFallbackStream,
    streams.length,
    findNextUntriedSourceIndex
  ]);

  // Report playback state to parent (used for Wi-Fi Remote two-way sync)
  useEffect(() => {
    onPlaybackMetaChange?.({
      isPlaying: status === 'playing',
      volume,
      muted,
      activeSourceIdx: safeStreamIdx,
      sourcesCount: streams.length,
      hudVisible: !hudManuallyHidden && (hudVisible || status !== 'playing' || menuOpen)
    });
  }, [
    onPlaybackMetaChange,
    status,
    volume,
    muted,
    safeStreamIdx,
    streams.length,
    hudManuallyHidden,
    hudVisible,
    menuOpen
  ]);

  // Reset per-channel state
  useEffect(() => {
    triedUrlsRef.current.clear();
    timeoutTriggeredForRef.current = '';
    setAutoSwitchNotice(null);
    setStreamIdx(0);
    setRetryToken(0);
    setBoostedStreams(null);
    setProbeMap(new Map());
    setAutoplayMutedHint(false);
    setHudManuallyHidden(false);
    setSourceMenuOpen(false);
    setSettingsMenuOpen(false);
    setHlsLevels([]);
    setSelectedLevel(-1);
    setActiveResolution(null);
    pokeHud();
    return clearHideTimer;
  }, [channel.id, pokeHud, clearHideTimer]);

  // Auto-hide HUD according to Player Settings (only when menu closed & pointer not hovering HUD controls)
  useEffect(() => {
    if (
      status === 'playing' &&
      hudVisible &&
      !hudManuallyHidden &&
      settings.autoHideHud &&
      !menuOpen &&
      !pointerOnHudRef.current
    ) {
      scheduleAutoHide();
    } else {
      clearHideTimer();
    }
    return clearHideTimer;
  }, [
    status,
    hudVisible,
    hudManuallyHidden,
    settings.autoHideHud,
    settings.autoHideDelayMs,
    menuOpen,
    scheduleAutoHide,
    clearHideTimer
  ]);

  const runStreamProbe = useCallback(
    async (allowReorder: boolean) => {
      setProbing(true);
      try {
        const res = await probeChannelStreams(channel.id);
        const map = new Map(res.rankedStreams.map((r) => [r.url, r]));
        setProbeMap(map);

        if (allowReorder && baseStreams.length > 1) {
          const best = res.rankedStreams.find((s) => s.ok);
          const primaryProbe = map.get(baseStreams[0]?.url);
          if (best && (!primaryProbe?.ok || best.latencyMs + 400 < primaryProbe.latencyMs)) {
            const reordered = [...baseStreams].sort((a, b) => {
              const ra = map.get(a.url);
              const rb = map.get(b.url);
              if (ra && rb) {
                if (ra.ok !== rb.ok) return ra.ok ? -1 : 1;
                return ra.latencyMs - rb.latencyMs;
              }
              return 0;
            });
            if (reordered[0]?.url !== baseStreams[0]?.url) {
              setBoostedStreams(reordered);
            }
          }
        }
      } catch {
        // Ignore probe errors
      } finally {
        setProbing(false);
      }
    },
    [channel.id, baseStreams]
  );

  // Automatic probe in Booster mode
  useEffect(() => {
    if (settings.streamMode !== 'booster') {
      setBoostedStreams(null);
      return;
    }
    void runStreamProbe(true);
  }, [channel.id, settings.streamMode, runStreamProbe]);

  // Fetch suggested similar channels on channel change (used on error screen)
  useEffect(() => {
    let cancelled = false;
    fetchChannelDetails(channel.id)
      .then((res) => {
        if (!cancelled) setSuggestions(res.suggestions.slice(0, 4));
      })
      .catch(() => {
        if (!cancelled) {
          setSuggestions(playlist.filter((c) => c.id !== channel.id).slice(0, 4));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [channel.id, playlist]);

  const currentIndex = useMemo(
    () => playlist.findIndex((c) => c.id === channel.id),
    [playlist, channel.id]
  );
  const hasNeighbors = playlist.length > 1 && currentIndex !== -1;

  const goPrevChannel = useCallback(() => {
    if (!hasNeighbors) return;
    const prevIdx = (currentIndex - 1 + playlist.length) % playlist.length;
    onSelectChannel(playlist[prevIdx]);
  }, [hasNeighbors, currentIndex, playlist, onSelectChannel]);

  const goNextChannel = useCallback(() => {
    if (!hasNeighbors) return;
    const nextIdx = (currentIndex + 1) % playlist.length;
    onSelectChannel(playlist[nextIdx]);
  }, [hasNeighbors, currentIndex, playlist, onSelectChannel]);

  // Sync volume & mute to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
  }, [volume, muted]);

  // Track Fullscreen API state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen restriction
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP restriction
    }
  }, []);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || status === 'error') return;
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
    pokeHud();
  }, [status, pokeHud]);

  // Listen for Wi-Fi Phone Remote player actions
  useEffect(() => {
    const onRemoteAction = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action: string; payload?: Record<string, unknown> }>).detail;
      if (!detail) return;
      pokeHud();
      switch (detail.action) {
        case 'play_pause':
          togglePlayPause();
          break;
        case 'prev_channel':
          goPrevChannel();
          break;
        case 'next_channel':
          goNextChannel();
          break;
        case 'mute_toggle':
          setMuted((m) => !m);
          break;
        case 'vol_up':
          setMuted(false);
          setVolume((v) => Math.min(1, Math.round((v + 0.08) * 100) / 100));
          break;
        case 'vol_down':
          setVolume((v) => Math.max(0, Math.round((v - 0.08) * 100) / 100));
          break;
        case 'set_volume':
          if (typeof detail.payload?.volume === 'number') {
            setMuted(false);
            setVolume(Math.min(1, Math.max(0, detail.payload.volume)));
          }
          break;
        case 'next_source':
          setStreamIdx((i) => (i + 1) % Math.max(1, streams.length));
          break;
        case 'set_source':
          if (typeof detail.payload?.index === 'number') {
            setStreamIdx(Math.max(0, Math.min(streams.length - 1, detail.payload.index)));
          }
          break;
        case 'toggle_hud':
          if (hudVisible) {
            clearHideTimer();
            setHudManuallyHidden(true);
            setHudVisible(false);
          } else {
            pokeHud();
          }
          break;
        case 'fullscreen':
          void toggleFullscreen();
          break;
        case 'retry':
          triggerManualRetry();
          break;
        case 'back':
          onClose();
          break;
      }
    };

    window.addEventListener('vistra-remote-player', onRemoteAction);
    return () => window.removeEventListener('vistra-remote-player', onRemoteAction);
  }, [
    clearHideTimer,
    goNextChannel,
    goPrevChannel,
    hudVisible,
    onClose,
    pokeHud,
    streams.length,
    toggleFullscreen,
    togglePlayPause
  ]);

  // Apply HLS ABR level capping dynamically
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || hlsLevels.length === 0) return;

    if (selectedLevel >= 0) {
      hls.autoLevelCapping = -1;
      hls.currentLevel = selectedLevel;
      return;
    }

    if (settings.streamMode === 'low_data') {
      const capTarget = findLowInternetLevel(hlsLevels);
      hls.autoLevelCapping = capTarget;
      hls.currentLevel = capTarget;
    } else {
      hls.autoLevelCapping = -1;
      hls.currentLevel = -1;
    }
  }, [selectedLevel, settings.streamMode, hlsLevels]);

  // Core stream loader & clean disposal
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentStream) return;

    const cleanupMedia = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    cleanupMedia();
    setStatus('loading');
    setErrorInfo(null);
    setHlsLevels([]);
    setSelectedLevel(-1);
    setActiveResolution(null);

    const streamUrl = currentStream.url;
    if (!streamUrl || isUnsupportedProtocol(streamUrl)) {
      setStatus('error');
      setErrorInfo({
        title: 'Unsupported Stream Protocol',
        detail: 'This channel uses a stream protocol or invalid URL not supported for browser playback.',
        unsupportedFormat: true
      });
      return cleanupMedia;
    }

    let preconnectLink: HTMLLinkElement | null = null;
    if (settings.streamMode === 'booster') {
      try {
        const origin = new URL(streamUrl).origin;
        preconnectLink = document.createElement('link');
        preconnectLink.rel = 'preconnect';
        preconnectLink.href = origin;
        preconnectLink.crossOrigin = 'anonymous';
        document.head.appendChild(preconnectLink);
      } catch {
        // Ignore
      }
    }

    let disposed = false;
    let networkRetries = 0;
    let mediaRetries = 0;

    const handleFailure = (info: PlayerErrorInfo) => {
      if (disposed) return;
      void reportStreamHealth(channel.id, streamUrl).catch(() => undefined);
      if (settings.autoFallbackStream) {
        const nextIdx = findNextUntriedSourceIndex(safeStreamIdx);
        if (nextIdx !== -1) {
          setAutoSwitchNotice(
            `Source ${safeStreamIdx + 1} unavailable · Switched to Source ${nextIdx + 1}/${streams.length}`
          );
          setStreamIdx(nextIdx);
          return;
        }
      }
      setStatus('error');
      setErrorInfo(info);
    };

    const startPlayback = async () => {
      if (!settings.autoplay || disposed) {
        setStatus('paused');
        return;
      }
      try {
        video.volume = volume;
        video.muted = muted;
        await video.play();
        if (!disposed) setStatus('playing');
      } catch (err) {
        if (disposed) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          try {
            video.muted = true;
            setMuted(true);
            setAutoplayMutedHint(true);
            await video.play();
            if (!disposed) setStatus('playing');
          } catch {
            setStatus('paused');
          }
        } else {
          setStatus('paused');
        }
      }
    };

    const isHlsTarget =
      currentStream.format === 'hls' || streamUrl.toLowerCase().includes('.m3u8');

    const onPlaying = () => {
      if (!disposed) setStatus('playing');
    };
    const onPause = () => {
      if (!disposed && !video.ended) setStatus('paused');
    };
    const onWaiting = () => {
      if (!disposed) setStatus('loading');
    };
    const onVideoError = () => {
      const code = video.error?.code;
      if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
        handleFailure({
          title: 'Unsupported Video Format',
          detail: 'This broadcast format or codec is not supported by your browser.',
          unsupportedFormat: true
        });
      } else {
        handleFailure({
          title: 'Channel Stream Offline',
          detail: 'The broadcaster server did not respond or is temporarily unavailable.'
        });
      }
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('error', onVideoError);

    if (isHlsTarget && Hls.isSupported()) {
      const isBooster = settings.streamMode === 'booster';
      const isLowData = settings.streamMode === 'low_data';

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: isBooster,
        startFragPrefetch: true,
        backBufferLength: isLowData ? 12 : 30,
        maxBufferLength: isLowData ? 14 : isBooster ? 36 : 24,
        maxMaxBufferLength: isLowData ? 24 : 60,
        maxBufferSize: isLowData ? 14 * 1000 * 1000 : 60 * 1000 * 1000,
        abrEwmaDefaultEstimate: isLowData ? 350_000 : isBooster ? 4_500_000 : 1_500_000,
        abrBandWidthFactor: isLowData ? 0.75 : 0.95,
        abrBandWidthUpFactor: isLowData ? 0.55 : 0.7,
        manifestLoadingMaxRetry: isLowData ? 3 : 2,
        fragLoadingMaxRetry: isLowData ? 4 : isBooster ? 3 : 2,
        fragLoadingTimeOut: isLowData ? 12000 : 10000,
        capLevelToPlayerSize: isLowData || !settings.preferHd
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (disposed) return;
        const levels: HlsQualityLevel[] = (data.levels || []).map((lvl, idx) => ({
          index: idx,
          height: lvl.height || 0,
          bitrate: lvl.bitrate || 0,
          label: lvl.height ? `${lvl.height}p` : `${Math.round((lvl.bitrate || 0) / 1000)}k`
        }));
        setHlsLevels(levels);

        if (isLowData && levels.length > 0) {
          const capTarget = findLowInternetLevel(levels);
          hls.autoLevelCapping = capTarget;
          hls.currentLevel = capTarget;
        }

        void startPlayback();
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        if (disposed) return;
        const lvl = hls.levels?.[data.level];
        if (lvl?.height) {
          setActiveResolution(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || disposed) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
          mediaRetries += 1;
          hls.recoverMediaError();
          return;
        }
        const statusCode = data.response?.code;
        if (statusCode === 403 || statusCode === 401) {
          handleFailure({
            title: 'Stream Access Restricted',
            detail:
              'The broadcaster declined playback (geo-restriction, hotlink restriction, or authorization required).'
          });
        } else {
          handleFailure({
            title: 'Unable to Play Channel',
            detail:
              'The live HLS stream is currently offline, timed out, or blocked by broadcaster CORS policy.'
          });
        }
      });

      hls.loadSource(streamUrl);
      hls.attachMedia(video);
    } else if (isHlsTarget && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      void startPlayback();
    } else if (!isHlsTarget && (currentStream.format === 'mp4' || currentStream.format === 'other')) {
      video.src = streamUrl;
      void startPlayback();
    } else {
      handleFailure({
        title: 'Unsupported Video Format',
        detail: 'Your browser cannot decode this stream format.',
        unsupportedFormat: true
      });
    }

    return () => {
      disposed = true;
      if (preconnectLink && preconnectLink.parentNode) {
        preconnectLink.parentNode.removeChild(preconnectLink);
      }
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('error', onVideoError);
      cleanupMedia();
    };
    // Intentionally excludes volume/muted/preferHd so volume drags don't tear down active HLS stream
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, currentStream?.url, retryToken, settings.autoplay, settings.autoFallbackStream, settings.streamMode, safeStreamIdx]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        pokeHud();
        setSourceMenuOpen(false);
        setSettingsMenuOpen(false);
        setGuideOpen((v) => !v);
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        if (hudVisible) {
          clearHideTimer();
          setSourceMenuOpen(false);
          setSettingsMenuOpen(false);
          setGuideOpen(false);
          setHudManuallyHidden(true);
          setHudVisible(false);
        } else {
          pokeHud();
        }
        return;
      }

      pokeHud();

      switch (e.key) {
        case ' ':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowUp':
          e.preventDefault();
          setMuted(false);
          setAutoplayMutedHint(false);
          setVolume((v) => Math.min(1, Math.round((v + 0.05) * 100) / 100));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume((v) => Math.max(0, Math.round((v - 0.05) * 100) / 100));
          break;
        case 'ArrowLeft':
          e.preventDefault();
          goPrevChannel();
          break;
        case 'ArrowRight':
          e.preventDefault();
          goNextChannel();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          setAutoplayMutedHint(false);
          setMuted((m) => !m);
          break;
        case 'Escape':
          e.preventDefault();
          if (sourceMenuOpen || settingsMenuOpen || guideOpen) {
            setSourceMenuOpen(false);
            setSettingsMenuOpen(false);
            setGuideOpen(false);
          } else if (document.fullscreenElement) {
            void document.exitFullscreen();
          } else {
            onClose();
          }
          break;
        case 'Backspace':
          e.preventDefault();
          onClose();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clearHideTimer,
    goNextChannel,
    goPrevChannel,
    hudVisible,
    onClose,
    pokeHud,
    guideOpen,
    settingsMenuOpen,
    sourceMenuOpen,
    toggleFullscreen,
    togglePlayPause
  ]);

  const showHud = !hudManuallyHidden && (hudVisible || status !== 'playing' || menuOpen);
  const currentLatency = probeMap.get(currentStream?.url || '')?.latencyMs;

  const hudPointerHandlers = {
    onMouseEnter: () => {
      pointerOnHudRef.current = true;
      clearHideTimer();
    },
    onMouseLeave: () => {
      pointerOnHudRef.current = false;
      scheduleAutoHide();
    },
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      pointerOnHudRef.current = true;
      clearHideTimer();
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeHud}
      onMouseLeave={() => {
        pointerOnHudRef.current = false;
        if (status === 'playing' && settings.autoHideHud && !menuOpen) {
          clearHideTimer();
          hideHudTimerRef.current = window.setTimeout(() => setHudVisible(false), 600);
        }
      }}
      onClick={() => {
        if (sourceMenuOpen || settingsMenuOpen || guideOpen) {
          setSourceMenuOpen(false);
          setSettingsMenuOpen(false);
          setGuideOpen(false);
        } else {
          pokeHud();
        }
      }}
      className={`fixed inset-0 z-50 bg-black flex items-center justify-center select-none ${
        !showHud && status === 'playing' ? 'cursor-none' : ''
      }`}
      role="dialog"
      aria-label={`Playing ${channel.name}`}
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        playsInline
        onClick={(e) => {
          e.stopPropagation();
          if (sourceMenuOpen || settingsMenuOpen) {
            setSourceMenuOpen(false);
            setSettingsMenuOpen(false);
            return;
          }
          if (!showHud) {
            pokeHud();
          } else {
            // Toggle HUD on touch or play/pause cleanly on desktop double click; single click toggles HUD cleanly if visible
            setHudManuallyHidden(true);
            setHudVisible(false);
          }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          togglePlayPause();
        }}
        className="w-full h-full object-contain bg-black"
      />

      {/* Interactive Liquid Glass Signal Tuning / Buffering Overlay */}
      {status === 'loading' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
        >
          <div className="relative max-w-md w-full rounded-[26px] liquid-glass-elevated p-5 sm:p-6 overflow-hidden shadow-2xl">
            <img
              src={getChannelThumbnail(channel)}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover grayscale opacity-20 pointer-events-none"
            />
            <div className="relative z-10 flex flex-col items-center text-center gap-4">
              {/* Broadcast Logo + Animated Signal Wave */}
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-12 rounded-2xl bg-white/[0.12] border border-white/[0.2] p-2 flex items-center justify-center shrink-0 shadow-lg">
                  <ChannelLogo key={channel.id} channel={channel} size="sm" className="w-full h-full" />
                </div>
                <div className="flex items-end gap-1 h-8 px-2" aria-hidden="true">
                  {[0, 0.16, 0.32, 0.48, 0.24].map((delay, idx) => (
                    <span
                      key={idx}
                      className="signal-bar w-1.5 h-full rounded-full bg-white"
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full pill-capsule text-[10px] font-semibold uppercase tracking-wider text-white/85">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  <span>
                    Tuning Signal · {bufferSeconds}s
                    {currentLatency ? ` · ${currentLatency}ms` : ''}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white truncate max-w-[320px]">
                  {channel.name}
                </h3>
                <p className="text-xs text-white/65">
                  {settings.autoFallbackStream && hasUntriedSource
                    ? `Auto-switching to backup source in ${Math.max(1, timeoutSec - bufferSeconds)}s if unresponsive`
                    : bufferSeconds >= 4
                      ? 'Taking a moment to lock stream · Try 2 Mbps mode or reconnect below'
                      : settings.streamMode === 'low_data'
                        ? 'Connecting via 2 Mbps Low Internet stabilizer…'
                        : settings.streamMode === 'booster'
                          ? 'Connecting via Network Booster fastest stream…'
                          : 'Establishing adaptive live stream…'}
                </p>
              </div>

              {/* Interactive Controls Directly While Buffering */}
              <div className="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      streamMode: settings.streamMode === 'low_data' ? 'booster' : 'low_data'
                    })
                  }
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    settings.streamMode === 'low_data' ? 'glass-pill-active' : 'glass-pill-idle'
                  }`}
                >
                  <Droplets className="w-3.5 h-3.5" />
                  <span>{settings.streamMode === 'low_data' ? '2 Mbps On' : 'Switch to 2 Mbps'}</span>
                </button>

                {streams.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setStreamIdx((i) => (i + 1) % streams.length)}
                    className="px-3.5 py-2 rounded-full glass-pill-idle text-xs font-medium inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      Source {((safeStreamIdx + 1) % streams.length) + 1}/{streams.length}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={triggerManualRetry}
                    className="px-3.5 py-2 rounded-full glass-pill-idle text-xs font-medium inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reconnect</span>
                  </button>
                )}

                {playlist.length > 1 && (
                  <button
                    type="button"
                    onClick={goNextChannel}
                    className="px-3.5 py-2 rounded-full glass-pill-idle text-xs font-medium inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                  >
                    <span>Next Channel</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Switch Source Toast */}
      {autoSwitchNotice && (
        <div className="fixed top-18 md:top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full liquid-glass-elevated text-white text-xs font-medium pointer-events-none">
          {autoSwitchNotice}
        </div>
      )}

      {/* Autoplay Muted Hint */}
      {autoplayMutedHint && status === 'playing' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMuted(false);
            setAutoplayMutedHint(false);
          }}
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full liquid-glass-elevated text-white text-xs font-semibold cursor-pointer"
        >
          Muted by browser policy · Tap or press M to unmute
        </button>
      )}

      {/* Playback Error Overlay */}
      {status === 'error' && errorInfo && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-40 bg-[#0B0D12]/92 backdrop-blur-2xl flex items-center justify-center p-4 md:p-6 overflow-y-auto"
        >
          <div className="max-w-xl w-full rounded-3xl liquid-glass-elevated p-6 md:p-8 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.1] border border-white/[0.16] p-1.5 shrink-0 flex items-center justify-center">
                <ChannelLogo key={channel.id} channel={channel} size="sm" className="w-full h-full" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/75 mb-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{errorInfo.title}</span>
                </div>
                <h2 className="font-display text-xl md:text-2xl font-bold text-white truncate">
                  {channel.name}
                </h2>
                <p className="text-xs md:text-sm text-white/60 mt-1">{errorInfo.detail}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={triggerManualRetry}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#0B0D12] text-xs md:text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Retry Stream
              </button>

              {streams.length > 1 && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triedUrlsRef.current.clear();
                    timeoutTriggeredForRef.current = '';
                    setStreamIdx((i) => (i + 1) % streams.length);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass text-white text-xs md:text-sm font-semibold cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  Switch Source ({((safeStreamIdx + 1) % streams.length) + 1}/{streams.length})
                </button>
              )}

              <button
                type="button"
                data-tv-focusable="true"
                onClick={onClose}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass text-white text-xs md:text-sm font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Channels
              </button>
            </div>

            {suggestions.length > 0 && (
              <div className="pt-4 border-t border-white/[0.1] space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                  Suggested Working Channels
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {suggestions.map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => onSelectChannel(alt)}
                      className="p-2.5 rounded-2xl liquid-glass-card flex items-center gap-3 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-white/[0.1] p-1 shrink-0 flex items-center justify-center">
                        <ChannelLogo key={alt.id} channel={alt} size="sm" className="w-full h-full" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{alt.name}</div>
                        <div className="text-[11px] text-white/55 truncate flex items-center gap-1">
                          <CountryFlag code={alt.countryCode} className="w-3 h-2" />
                          <span>{alt.country}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle top & bottom gradient scrims */}
      <div
        className={`absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 to-transparent pointer-events-none transition-opacity duration-300 ${
          showHud ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        className={`absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/80 to-transparent pointer-events-none transition-opacity duration-300 ${
          showHud ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Top Floating Monochrome Liquid-Glass Pill Bar */}
      <header
        {...hudPointerHandlers}
        onClick={(e) => e.stopPropagation()}
        className={`fixed top-3 md:top-5 inset-x-3 md:inset-x-8 z-50 flex items-center justify-between gap-2 px-3 md:px-4 py-2 rounded-full liquid-glass transition-all duration-300 ${
          showHud ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to channels"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/[0.12] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="w-7 h-7 rounded-lg bg-white/[0.12] border border-white/[0.16] p-1 shrink-0 flex items-center justify-center">
            <ChannelLogo key={channel.id} channel={channel} size="sm" className="w-full h-full" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm md:text-base font-bold text-white truncate">
                {channel.name}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full pill-capsule text-[10px] font-semibold text-white shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                LIVE
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-white/60 truncate">
              <CountryFlag code={channel.countryCode} className="w-3.5 h-2.5" />
              <span>
                {channel.country} · {channel.language}
                {activeResolution || currentStream?.quality
                  ? ` · ${activeResolution || currentStream?.quality}`
                  : ''}
                {currentLatency ? ` · ${currentLatency}ms` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Dedicated Live Guide + Source Switcher + Favourite + Settings Gear */}
        <div className="flex items-center gap-1.5 md:gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={() => {
              setSourceMenuOpen(false);
              setSettingsMenuOpen(false);
              setGuideOpen((v) => !v);
            }}
            aria-expanded={guideOpen}
            aria-label="Open live channel guide"
            title="Live Channel Guide (G)"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
              guideOpen ? 'glass-pill-active' : 'pill-capsule text-white hover:bg-white/[0.14]'
            }`}
          >
            <ListVideo className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Guide</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsMenuOpen(false);
              setGuideOpen(false);
              setSourceMenuOpen((v) => !v);
            }}
            aria-expanded={sourceMenuOpen}
            aria-label="Switch stream source"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
              sourceMenuOpen
                ? 'bg-white text-[#0B0D12] border-white'
                : 'pill-capsule text-white hover:bg-white/[0.14]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              Source {safeStreamIdx + 1}/{streams.length}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                sourceMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => toggleFavorite(channel)}
            aria-label={favored ? 'Remove from Favourites' : 'Add to Favourites'}
            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
              favored
                ? 'bg-white text-[#0B0D12] border-white'
                : 'pill-capsule text-white/80 hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${favored ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => openAddToHomeScreen(channel)}
            aria-label={`Add ${channel.name} to Home Screen`}
            title="Add Channel to Home Screen"
            className="w-8 h-8 rounded-full flex items-center justify-center border pill-capsule text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            <SquarePlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSourceMenuOpen(false);
              setGuideOpen(false);
              setSettingsMenuOpen((v) => !v);
            }}
            aria-expanded={settingsMenuOpen}
            aria-label="Player Settings"
            title="Player & Auto-Hide Settings"
            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
              settingsMenuOpen
                ? 'bg-white text-[#0B0D12] border-white'
                : 'pill-capsule text-white/80 hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {/* Source Switcher Liquid Glass Popover */}
          <AnimatePresence>
            {sourceMenuOpen && (
              <motion.div
                {...hudPointerHandlers}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-[calc(100%+10px)] right-0 w-72 max-w-[calc(100vw-24px)] rounded-2xl liquid-glass-elevated p-2 z-50"
              >
                <div className="px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                    Stream Sources
                  </span>
                  <button
                    type="button"
                    disabled={probing}
                    onClick={() => void runStreamProbe(false)}
                    className="text-[11px] font-semibold text-white hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {probing ? 'Testing…' : 'Test Speeds'}
                  </button>
                </div>

                <div className="flex flex-col gap-1 mt-1">
                  {streams.map((s, idx) => {
                    const active = idx === safeStreamIdx;
                    const probed = probeMap.get(s.url);
                    return (
                      <button
                        key={s.url}
                        type="button"
                        onClick={() => {
                          triedUrlsRef.current.clear();
                          timeoutTriggeredForRef.current = '';
                          setStreamIdx(idx);
                          setSourceMenuOpen(false);
                          pokeHud();
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#0B0D12]'
                            : 'hover:bg-white/[0.1] text-white/80 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">
                            Source {idx + 1} · {s.quality || s.format.toUpperCase()}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              active ? 'text-[#0B0D12]/70' : 'text-white/50'
                            }`}
                          >
                            {s.format.toUpperCase()}
                            {probed
                              ? probed.ok
                                ? ` · ${probed.latencyMs} ms`
                                : ' · Offline'
                              : ''}
                          </div>
                        </div>
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Auto-Hide & Quality Player Settings Liquid Glass Popover */}
      <AnimatePresence>
        {settingsMenuOpen && showHud && (
          <motion.aside
            {...hudPointerHandlers}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-20 md:bottom-24 right-3 md:right-8 w-80 max-w-[calc(100vw-24px)] max-h-[68vh] overflow-y-auto no-scrollbar rounded-2xl liquid-glass-elevated p-4 z-50 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">Player Settings</h3>
              <button
                type="button"
                onClick={() => setSettingsMenuOpen(false)}
                aria-label="Close player settings"
                className="w-7 h-7 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Auto-Hide Controls Toggle */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-white">Auto-Hide Controls</div>
                <div className="text-[11px] text-white/50">Fade UI automatically while playing</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoHideHud}
                onClick={() => updateSettings({ autoHideHud: !settings.autoHideHud })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                  settings.autoHideHud ? 'bg-white' : 'bg-white/20'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full transition-transform ${
                    settings.autoHideHud ? 'translate-x-6 bg-[#0B0D12]' : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>

            {/* Auto-Hide Delay Pills */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-white/60">Auto-Hide Delay</div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-full pill-capsule">
                {[
                  { label: '1.5s', ms: 1500, hide: true },
                  { label: '2.5s', ms: 2500, hide: true },
                  { label: '4s', ms: 4000, hide: true },
                  { label: 'Never', ms: 0, hide: false }
                ].map((opt) => {
                  const active = opt.hide
                    ? settings.autoHideHud && settings.autoHideDelayMs === opt.ms
                    : !settings.autoHideHud;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() =>
                        updateSettings({
                          autoHideHud: opt.hide,
                          autoHideDelayMs: opt.hide ? opt.ms : settings.autoHideDelayMs
                        })
                      }
                      className={`py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-white text-[#0B0D12]' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Streaming Mode */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-white/60">Streaming Mode</div>
              <div className="flex flex-col gap-1">
                {(
                  [
                    { id: 'booster', label: 'Network Booster', icon: Zap, badge: 'Fastest' },
                    { id: 'balanced', label: 'Balanced Adaptive', icon: Gauge, badge: 'Auto' },
                    { id: 'low_data', label: '2 Mbps Low Internet', icon: Droplets, badge: '<=480p' }
                  ] as const
                ).map((m) => {
                  const MIcon = m.icon;
                  const active = settings.streamMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateSettings({ streamMode: m.id as StreamMode })}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#0B0D12]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <MIcon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </span>
                      <span className={`text-[10px] ${active ? 'text-[#0B0D12]/70' : 'text-white/50'}`}>
                        {m.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Video Quality (always visible — shows native quality or selectable ABR levels) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-white/60">Video Quality</div>
              {hlsLevels.length > 1 ? (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedLevel(-1)}
                    className={`px-2 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                      selectedLevel === -1
                        ? 'bg-white text-[#0B0D12]'
                        : 'bg-white/[0.06] text-white/75 hover:text-white'
                    }`}
                  >
                    Auto
                  </button>
                  {hlsLevels.map((lvl) => (
                    <button
                      key={lvl.index}
                      type="button"
                      onClick={() => setSelectedLevel(lvl.index)}
                      className={`px-2 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                        selectedLevel === lvl.index
                          ? 'bg-white text-[#0B0D12]'
                          : 'bg-white/[0.06] text-white/75 hover:text-white'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-white/[0.06] text-xs text-white/80 flex items-center justify-between">
                  <span>Stream Quality</span>
                  <span className="font-semibold text-white">
                    {activeResolution || currentStream?.quality || 'Native Live'}
                  </span>
                </div>
              )}
            </div>

            {/* Auto-Fallback toggle & unresponsive timeout */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.1]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-white/80">Auto-switch unresponsive source</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.autoFallbackStream}
                  onClick={() => updateSettings({ autoFallbackStream: !settings.autoFallbackStream })}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                    settings.autoFallbackStream ? 'bg-white' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                      settings.autoFallbackStream ? 'translate-x-4.5 bg-[#0B0D12]' : 'translate-x-1 bg-white'
                    }`}
                  />
                </button>
              </div>

              {settings.autoFallbackStream && (
                <div className="space-y-1">
                  <div className="text-[11px] text-white/55">Wait before auto-switch</div>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.06]">
                    {[
                      { label: '30s', sec: 30 },
                      { label: '1m', sec: 60 },
                      { label: '90s', sec: 90 },
                      { label: '2m', sec: 120 }
                    ].map((opt) => (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() => updateSettings({ streamTimeoutSec: opt.sec })}
                        className={`py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                          settings.streamTimeoutSec === opt.sec
                            ? 'bg-white text-[#0B0D12]'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Bottom Centered Floating Monochrome Liquid-Glass Control Dock */}
      <div
        {...hudPointerHandlers}
        onClick={(e) => e.stopPropagation()}
        className={`fixed bottom-3 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-24px)] px-3 md:px-4 py-2 rounded-full pill-capsule flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 md:gap-2 transition-all duration-300 ${
          showHud ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <button
          type="button"
          disabled={!hasNeighbors}
          onClick={goPrevChannel}
          aria-label="Previous channel"
          title="Previous Channel (Left Arrow)"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={status === 'playing' ? 'Pause' : 'Play'}
          className="w-10 h-10 rounded-full bg-white text-[#0B0D12] hover:bg-white/90 flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer"
        >
          {status === 'playing' ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          disabled={!hasNeighbors}
          onClick={goNextChannel}
          aria-label="Next channel"
          title="Next Channel (Right Arrow)"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="hidden sm:block w-px h-5 bg-white/[0.15] mx-0.5" />

        {/* Volume */}
        <div className="flex items-center gap-1.5 px-1">
          <button
            type="button"
            onClick={() => {
              setAutoplayMutedHint(false);
              setMuted((m) => !m);
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="w-7 h-7 rounded-full hover:bg-white/[0.12] text-white flex items-center justify-center cursor-pointer"
          >
            {muted || volume === 0 ? (
              <VolumeX className="w-4 h-4 text-white/60" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            onChange={(e) => {
              setMuted(false);
              setAutoplayMutedHint(false);
              setVolume(Number(e.target.value));
            }}
            className="glass-slider w-16 md:w-20 cursor-pointer"
          />
        </div>

        <div className="hidden sm:block w-px h-5 bg-white/[0.15] mx-0.5" />

        {/* 2 Mbps Low Internet Quick Toggle */}
        <button
          type="button"
          onClick={() => {
            updateSettings({
              streamMode: settings.streamMode === 'low_data' ? 'booster' : 'low_data'
            });
            pokeHud();
          }}
          title="Toggle 2 Mbps Low Internet Mode"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
            settings.streamMode === 'low_data'
              ? 'bg-white text-[#0B0D12] border-white'
              : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.14] text-white/85'
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          <span>2 Mbps</span>
        </button>

        {/* Quick Channel Guide + Source Switch Buttons inside bottom dock */}
        <button
          type="button"
          onClick={() => {
            setSettingsMenuOpen(false);
            setSourceMenuOpen(false);
            setGuideOpen((v) => !v);
          }}
          title="Channel Guide (G)"
          aria-label="Toggle live channel guide"
          className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
            guideOpen
              ? 'glass-pill-active'
              : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-white'
          }`}
        >
          <ListVideo className="w-3.5 h-3.5" />
          <span>Guide</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSettingsMenuOpen(false);
            setGuideOpen(false);
            setSourceMenuOpen((v) => !v);
          }}
          title="Switch Broadcast Source"
          className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-[11px] font-medium text-white cursor-pointer"
        >
          <Layers className="w-3 h-3" />
          <span>
            {safeStreamIdx + 1}/{streams.length}
          </span>
        </button>

        <button
          type="button"
          onClick={triggerManualRetry}
          aria-label="Retry stream"
          title="Retry Stream"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            clearHideTimer();
            setSourceMenuOpen(false);
            setSettingsMenuOpen(false);
            setGuideOpen(false);
            setHudManuallyHidden(true);
            setHudVisible(false);
          }}
          aria-label="Hide Player UI"
          title="Hide UI (H)"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>

        {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
          <button
            type="button"
            onClick={() => void togglePiP()}
            aria-label="Picture in Picture"
            title="Picture in Picture"
            className="hidden sm:flex w-8 h-8 rounded-full hover:bg-white/[0.12] text-white/80 hover:text-white items-center justify-center cursor-pointer"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          title="Fullscreen (F)"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
        >
          {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
        </button>
      </div>

      {/* In-Player Liquid Glass Live Channel Guide Drawer (shortcut: G) */}
      <AnimatePresence>
        {guideOpen && (
          <motion.aside
            {...hudPointerHandlers}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, x: -18, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -18, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            aria-label="In-player channel guide"
            className="fixed top-16 md:top-20 bottom-20 left-3 md:left-6 z-50 w-[calc(100vw-24px)] sm:w-88 rounded-3xl liquid-glass-elevated p-4 flex flex-col gap-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListVideo className="w-4 h-4 text-white/80" />
                <span className="font-display text-sm font-bold text-white">Live Channel Guide</span>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close channel guide"
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-white/65 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={guideQuery}
                onChange={(e) => setGuideQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setGuideOpen(false);
                  }
                }}
                placeholder="Jump to any channel…"
                aria-label="Search channels in guide"
                className="w-full h-9 pl-8 pr-3 rounded-full bg-black/50 border border-white/[0.14] text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-white/40"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-black/50 border border-white/[0.1]">
              {[
                { id: 'queue' as const, label: `Queue (${playlist.length})` },
                { id: 'favorites' as const, label: `Saved (${favorites.length})` },
                { id: 'recent' as const, label: `Recent (${history.length})` }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setGuideTab(t.id)}
                  className={`py-1.5 px-2 rounded-full text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    guideTab === t.id ? 'glass-pill-active' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5 pr-0.5">
              {guideChannels.length === 0 ? (
                <p className="py-10 text-center text-xs text-white/55">
                  {loadingGuideSearch ? 'Searching directory…' : 'No matching channels found.'}
                </p>
              ) : (
                guideChannels.slice(0, 80).map((item) => {
                  const isCurrent = item.id === channel.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setGuideOpen(false);
                        if (!isCurrent) onSelectChannel(item);
                      }}
                      className={`w-full p-2 rounded-2xl flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                        isCurrent
                          ? 'glass-pill-active'
                          : 'bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-white'
                      }`}
                    >
                      <div className="w-9 h-7 rounded-lg bg-white/[0.12] border border-white/[0.14] p-0.5 shrink-0 flex items-center justify-center">
                        <ChannelLogo key={item.id} channel={item} size="sm" className="w-full h-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{item.name}</div>
                        <div
                          className={`text-[10px] truncate flex items-center gap-1 ${
                            isCurrent ? 'opacity-75' : 'text-white/55'
                          }`}
                        >
                          <CountryFlag code={item.countryCode} className="w-3 h-2" />
                          <span className="truncate">
                            {item.country} · {item.category}
                          </span>
                        </div>
                      </div>
                      {isCurrent && (
                        <div className="flex items-end gap-0.5 h-3.5 px-1 shrink-0" aria-hidden="true">
                          {[0, 0.15, 0.3].map((d, i) => (
                            <span
                              key={i}
                              className="signal-bar w-0.5 h-full rounded-full bg-current"
                              style={{ animationDelay: `${d}s` }}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
