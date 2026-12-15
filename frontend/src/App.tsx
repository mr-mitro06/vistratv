import { Baby, Loader2, Trophy } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AddToHomeScreenModal } from './components/AddToHomeScreenModal';
import { InstallAppModal } from './components/InstallAppModal';
import { Navbar } from './components/Navbar';
import { PhoneRemoteView } from './components/PhoneRemoteView';
import { RemotePairingModal } from './components/RemotePairingModal';
import { AppProvider, useApp } from './context/AppContext';
import { useTVNavigation } from './hooks/useTVNavigation';
import { HomePage } from './pages/HomePage';
import {
  ensureStaticModeDetected,
  fetchChannelDetails,
  isStaticHostMode,
  pushTvRemoteState
} from './services/api';
import type { NavPage, StreamMode } from './types/tv';

const VideoPlayer = lazy(() =>
  import('./components/VideoPlayer').then((m) => ({ default: m.VideoPlayer }))
);
const LiveTVPage = lazy(() =>
  import('./pages/LiveTVPage').then((m) => ({ default: m.LiveTVPage }))
);
const CategorySpotlightPage = lazy(() =>
  import('./components/CategorySpotlightPage').then((m) => ({ default: m.CategorySpotlightPage }))
);
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage }))
);
const CountriesPage = lazy(() =>
  import('./pages/CountriesPage').then((m) => ({ default: m.CountriesPage }))
);
const FavoritesPage = lazy(() =>
  import('./pages/FavoritesPage').then((m) => ({ default: m.FavoritesPage }))
);
const RecentPage = lazy(() =>
  import('./pages/RecentPage').then((m) => ({ default: m.RecentPage }))
);
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

const ROOM_STORAGE_KEY = 'vistra_tv_room';
const VALID_PAGES = new Set<NavPage>([
  'home',
  'live',
  'sports',
  'kids',
  'categories',
  'countries',
  'favorites',
  'recent',
  'search',
  'settings'
]);

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function getInitialRemoteParam(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('remote');
    if (raw && /^[A-Za-z0-9]{4,8}$/.test(raw.trim())) {
      return raw.trim().toUpperCase();
    }
  } catch {
    // Ignore malformed query string
  }
  return null;
}

function loadOrCreateRoomCode(remoteParam: string | null): string {
  if (remoteParam) return remoteParam;
  try {
    const saved = window.sessionStorage.getItem(ROOM_STORAGE_KEY);
    if (saved && /^[A-Z0-9]{4,8}$/.test(saved)) return saved;
  } catch {
    // Ignore sessionStorage errors
  }
  const fresh = generateRoomCode();
  try {
    window.sessionStorage.setItem(ROOM_STORAGE_KEY, fresh);
  } catch {
    // Ignore sessionStorage errors
  }
  return fresh;
}

function PageFallback() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <Loader2 className="w-7 h-7 text-white/75 animate-spin" />
    </div>
  );
}

function AppShell() {
  const {
    page,
    isNotFound,
    navigate,
    goBack,
    player,
    playChannel,
    closePlayer,
    switchPlayerChannel,
    homeScreenChannel,
    closeAddToHomeScreen,
    installModalOpen,
    setInstallModalOpen,
    settings,
    updateSettings
  } = useApp();

  const initialRemoteParam = getInitialRemoteParam();
  const [phoneRemoteMode, setPhoneRemoteMode] = useState<boolean>(() => Boolean(initialRemoteParam));
  const [roomCode, setRoomCode] = useState<string>(() => loadOrCreateRoomCode(initialRemoteParam));
  const [remoteModalOpen, setRemoteModalOpen] = useState(false);
  const [remoteConnectedCount, setRemoteConnectedCount] = useState(0);
  const [playbackMeta, setPlaybackMeta] = useState({
    isPlaying: false,
    volume: settings.defaultVolume,
    muted: false,
    activeSourceIdx: 0,
    sourcesCount: 1,
    hudVisible: true
  });

  useTVNavigation({
    disabled:
      Boolean(player) ||
      remoteModalOpen ||
      phoneRemoteMode ||
      Boolean(homeScreenChannel) ||
      installModalOpen,
    onBack: () => {
      if (homeScreenChannel) {
        closeAddToHomeScreen();
        return;
      }
      if (installModalOpen) {
        setInstallModalOpen(false);
        return;
      }
      if (remoteModalOpen) {
        setRemoteModalOpen(false);
        return;
      }
      goBack();
    },
    onQuickSearch: () => navigate('search')
  });

  const handleRegenerateRoom = useCallback(() => {
    const next = generateRoomCode();
    setRoomCode(next);
    try {
      window.sessionStorage.setItem(ROOM_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleExitPhoneRemote = useCallback(() => {
    setPhoneRemoteMode(false);
    const fresh = loadOrCreateRoomCode(null);
    setRoomCode(fresh);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('remote')) {
        url.searchParams.delete('remote');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history API errors
    }
  }, []);

  // Keep latest handlers accessible in SSE subscription without re-opening EventSource on every page switch
  const latestRef = useRef({
    player,
    navigate,
    goBack,
    playChannel,
    closePlayer,
    updateSettings
  });
  latestRef.current = {
    player,
    navigate,
    goBack,
    playChannel,
    closePlayer,
    updateSettings
  };

  // Push TV playback/navigation status to paired phones
  const syncStateToRemotes = useCallback(() => {
    if (phoneRemoteMode || isStaticHostMode()) return;
    const ch = latestRef.current.player?.channel ?? null;
    void pushTvRemoteState(roomCode, {
      page,
      isPlaying: playbackMeta.isPlaying,
      volume: playbackMeta.volume,
      muted: playbackMeta.muted,
      streamMode: settings.streamMode,
      activeSourceIdx: playbackMeta.activeSourceIdx,
      sourcesCount: playbackMeta.sourcesCount,
      hudVisible: playbackMeta.hudVisible,
      channel: ch
        ? {
            id: ch.id,
            name: ch.name,
            category: ch.category,
            country: ch.country,
            countryCode: ch.countryCode,
            quality: ch.quality
          }
        : null,
      updatedAt: Date.now()
    }).catch(() => {
      // Ignore transient LAN state sync errors
    });
  }, [page, phoneRemoteMode, playbackMeta, roomCode, settings.streamMode]);

  useEffect(() => {
    if (phoneRemoteMode) return;
    const timer = window.setTimeout(syncStateToRemotes, 80);
    return () => window.clearTimeout(timer);
  }, [phoneRemoteMode, syncStateToRemotes]);

  // Subscribe TV app to phone remote SSE commands (local/self-hosted Node mode only)
  useEffect(() => {
    if (phoneRemoteMode) return;
    let disposed = false;
    let es: EventSource | null = null;

    void ensureStaticModeDetected().then((staticOnly) => {
      if (disposed || staticOnly) return;

      es = new EventSource(`/api/remote/events?room=${encodeURIComponent(roomCode)}`);

      const onConnected = (evt: MessageEvent) => {
        try {
          const data = JSON.parse(evt.data) as { remoteCount?: number };
          setRemoteConnectedCount(data.remoteCount || 0);
          syncStateToRemotes();
        } catch {
          // Ignore parse error
        }
      };

      const onRemoteCount = (evt: MessageEvent) => {
        try {
          const data = JSON.parse(evt.data) as { remoteCount?: number };
          setRemoteConnectedCount(data.remoteCount || 0);
          if ((data.remoteCount || 0) > 0) {
            syncStateToRemotes();
          }
        } catch {
          // Ignore parse error
        }
      };

      const onCommand = (evt: MessageEvent) => {
        try {
          const msg = JSON.parse(evt.data) as {
            action?: string;
            payload?: Record<string, unknown>;
          };
          const action = msg.action || '';
          const payload = msg.payload || {};
          const ctx = latestRef.current;

          switch (action) {
            case 'scroll': {
              const dx = typeof payload.dx === 'number' ? payload.dx : 0;
              const dy = typeof payload.dy === 'number' ? payload.dy : 0;
              window.scrollBy({
                left: dx,
                top: dy,
                behavior: Math.abs(dy) >= 240 ? 'smooth' : 'auto'
              });
              break;
            }
            case 'dpad': {
              const key = typeof payload.key === 'string' ? payload.key : '';
              if (ctx.player) {
                const map: Record<string, string> = {
                  up: 'vol_up',
                  down: 'vol_down',
                  left: 'prev_channel',
                  right: 'next_channel',
                  enter: 'play_pause',
                  back: 'back'
                };
                if (key === 'home') {
                  ctx.closePlayer();
                  ctx.navigate('home');
                } else if (map[key]) {
                  window.dispatchEvent(
                    new CustomEvent('vistra-remote-player', { detail: { action: map[key], payload } })
                  );
                }
                return;
              }

              if (key === 'home') {
                ctx.navigate('home');
              } else if (key === 'back') {
                ctx.goBack();
              } else if (key === 'enter') {
                const active = document.activeElement as HTMLElement | null;
                if (active && active !== document.body && active.dataset.tvFocusable === 'true') {
                  active.click();
                } else {
                  const first = document.querySelector<HTMLElement>('[data-tv-focusable="true"]');
                  if (first) {
                    first.focus();
                    first.click();
                  }
                }
              } else {
                const keyMap: Record<string, string> = {
                  up: 'ArrowUp',
                  down: 'ArrowDown',
                  left: 'ArrowLeft',
                  right: 'ArrowRight'
                };
                if (keyMap[key]) {
                  window.dispatchEvent(
                    new KeyboardEvent('keydown', { key: keyMap[key], bubbles: true, cancelable: true })
                  );
                }
              }
              break;
            }
            case 'player_action': {
              const playerAction = typeof payload.action === 'string' ? payload.action : '';
              if (playerAction) {
                window.dispatchEvent(
                  new CustomEvent('vistra-remote-player', { detail: { action: playerAction, payload } })
                );
              }
              break;
            }
            case 'set_volume': {
              const vol = typeof payload.volume === 'number' ? payload.volume : null;
              if (vol !== null) {
                if (ctx.player) {
                  window.dispatchEvent(
                    new CustomEvent('vistra-remote-player', {
                      detail: { action: 'set_volume', payload: { volume: vol } }
                    })
                  );
                }
                ctx.updateSettings({ defaultVolume: Math.min(1, Math.max(0, vol)) });
              }
              break;
            }
            case 'set_source': {
              window.dispatchEvent(
                new CustomEvent('vistra-remote-player', { detail: { action: 'set_source', payload } })
              );
              break;
            }
            case 'set_stream_mode': {
              const mode = payload.mode;
              if (mode === 'booster' || mode === 'balanced' || mode === 'low_data') {
                ctx.updateSettings({ streamMode: mode as StreamMode });
              }
              break;
            }
            case 'navigate': {
              const target = typeof payload.page === 'string' ? (payload.page as NavPage) : 'home';
              if (ctx.player) ctx.closePlayer();
              if (VALID_PAGES.has(target)) {
                ctx.navigate(target);
              }
              break;
            }
            case 'search_query': {
              const q = typeof payload.q === 'string' ? payload.q.trim() : '';
              if (ctx.player) ctx.closePlayer();
              if (q) {
                ctx.navigate('live', { q });
              }
              break;
            }
            case 'play_channel': {
              const channelId = typeof payload.channelId === 'string' ? payload.channelId : '';
              if (channelId) {
                void fetchChannelDetails(channelId)
                  .then(({ channel, suggestions }) => {
                    ctx.playChannel(channel, [channel, ...suggestions]);
                  })
                  .catch(() => {
                    // Ignore missing channel
                  });
              }
              break;
            }
          }
        } catch {
          // Ignore malformed command payload
        }
      };

      es.addEventListener('connected', onConnected);
      es.addEventListener('remote_count', onRemoteCount);
      es.addEventListener('command', onCommand);
    });

    return () => {
      disposed = true;
      es?.close();
    };
  }, [phoneRemoteMode, roomCode, syncStateToRemotes]);

  if (phoneRemoteMode) {
    return (
      <PhoneRemoteView initialRoom={roomCode} onExitRemoteMode={handleExitPhoneRemote} />
    );
  }

  return (
    <div
      className="relative min-h-screen text-[var(--text-primary)] md:p-3 lg:p-5 flex justify-center overflow-x-hidden transition-colors duration-300"
      style={{ background: 'var(--bg-canvas)' }}
    >
      {/* Subtle monochrome liquid ambient canvas behind floating glass shell */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div
          className="liquid-ambient-float absolute -top-44 left-1/4 w-[640px] h-[540px] rounded-full blur-[150px]"
          style={{ background: 'var(--orb-1)' }}
        />
        <div
          className="liquid-ambient-float absolute bottom-[-180px] -right-32 w-[540px] h-[480px] rounded-full blur-[160px]"
          style={{ background: 'var(--orb-2)' }}
        />
      </div>

      {/* Floating macOS 26 / iOS 26 Monochrome Liquid Glass App Container */}
      <div className="relative z-10 w-full max-w-[1520px] min-h-screen md:min-h-[calc(100vh-2.5rem)] liquid-glass-shell md:rounded-[28px] flex flex-col">
        <Navbar
          onOpenRemoteModal={() => setRemoteModalOpen(true)}
          onEnterPhoneRemote={() => setPhoneRemoteMode(true)}
          remoteConnectedCount={remoteConnectedCount}
        />

        <div className="relative flex-1">
          <Suspense fallback={<PageFallback />}>
            {isNotFound ? (
              <NotFoundPage />
            ) : (
              <>
                {page === 'home' && <HomePage />}
            {page === 'live' && <LiveTVPage />}
            {page === 'sports' && (
              <CategorySpotlightPage
                title="Live Sports"
                subtitle="Live sports broadcasts, stadiums, motorsports and global leagues"
                badgeText="Sports"
                accentGradient="radial-gradient(ellipse 65% 80% at 80% 25%, rgba(255, 255, 255, 0.10), transparent 70%)"
                icon={<Trophy className="w-3.5 h-3.5" />}
                baseFilter={(ch) => ch.categories.some((c) => c.toLowerCase() === 'sports')}
                quickChips={[
                  { id: 'in', label: 'India', match: (ch) => ch.countryCode === 'IN' },
                  { id: 'us', label: 'United States', match: (ch) => ch.countryCode === 'US' },
                  { id: 'uk', label: 'United Kingdom', match: (ch) => ch.countryCode === 'GB' },
                  {
                    id: 'hd',
                    label: 'HD Streams',
                    match: (ch) => /1080|720/i.test(ch.quality || '')
                  }
                ]}
                searchPlaceholder="Search sports channels, cricket, football…"
              />
            )}
            {page === 'kids' && (
              <CategorySpotlightPage
                title="Kids & Animation"
                subtitle="Cartoons, family animation, and educational children's television"
                badgeText="Kids"
                accentGradient="radial-gradient(ellipse 65% 80% at 80% 25%, rgba(255, 255, 255, 0.09), transparent 70%)"
                icon={<Baby className="w-3.5 h-3.5" />}
                baseFilter={(ch) =>
                  ch.categories.some((c) => {
                    const lower = c.toLowerCase();
                    return lower === 'kids' || lower === 'animation' || lower === 'family';
                  })
                }
                quickChips={[
                  {
                    id: 'kids_only',
                    label: 'Kids Channels',
                    match: (ch) => ch.categories.some((c) => c.toLowerCase() === 'kids')
                  },
                  {
                    id: 'anim',
                    label: 'Animation',
                    match: (ch) => ch.categories.some((c) => c.toLowerCase() === 'animation')
                  },
                  {
                    id: 'edu',
                    label: 'Educational',
                    match: (ch) => ch.categories.some((c) => c.toLowerCase().includes('educat'))
                  },
                  { id: 'in', label: 'India', match: (ch) => ch.countryCode === 'IN' },
                  {
                    id: 'eng',
                    label: 'English',
                    match: (ch) => ch.languages.some((l) => l.toLowerCase() === 'english')
                  }
                ]}
                searchPlaceholder="Search cartoons, kids channels, animation…"
              />
            )}
            {page === 'categories' && <CategoriesPage />}
            {page === 'countries' && <CountriesPage />}
            {page === 'favorites' && <FavoritesPage />}
            {page === 'recent' && <RecentPage />}
            {page === 'search' && <SearchPage />}
                {page === 'settings' && <SettingsPage />}
              </>
            )}
          </Suspense>
        </div>
      </div>

      {remoteModalOpen && (
        <RemotePairingModal
          roomCode={roomCode}
          remoteCount={remoteConnectedCount}
          onClose={() => setRemoteModalOpen(false)}
          onRegenerateRoom={handleRegenerateRoom}
          onSwitchToPhoneRemote={() => {
            setRemoteModalOpen(false);
            setPhoneRemoteMode(true);
          }}
        />
      )}

      {player && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white/80 animate-spin" />
            </div>
          }
        >
          <VideoPlayer
            channel={player.channel}
            playlist={player.playlist}
            onClose={closePlayer}
            onSelectChannel={switchPlayerChannel}
            onPlaybackMetaChange={setPlaybackMeta}
          />
        </Suspense>
      )}

      {homeScreenChannel && (
        <AddToHomeScreenModal channel={homeScreenChannel} onClose={closeAddToHomeScreen} />
      )}

      {installModalOpen && <InstallAppModal onClose={() => setInstallModalOpen(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
