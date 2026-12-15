import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearFailedLogoCache } from '../components/ChannelLogo';
import {
  clearServerCache,
  fetchChannelDetails,
  fetchHealth,
  refreshCatalog
} from '../services/api';
import { getAppBase, restoreDefaultManifestMetadata, stripAppBase } from '../utils/pwa';
import {
  loadFavorites,
  loadHistory,
  loadSettings,
  saveFavorites,
  saveHistory,
  saveSettings
} from '../services/storage';
import type {
  AppSettings,
  Channel,
  HealthStatus,
  LiveFilterState,
  NavPage,
  RecentWatchItem
} from '../types/tv';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PlayerState {
  channel: Channel;
  playlist: Channel[];
}

interface AppContextValue {
  page: NavPage;
  isNotFound: boolean;
  navigate: (page: NavPage, filters?: Partial<LiveFilterState>) => void;
  goBack: () => void;
  liveFilters: LiveFilterState;
  setLiveFilters: React.Dispatch<React.SetStateAction<LiveFilterState>>;
  favorites: Channel[];
  favoriteIds: Set<string>;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (channel: Channel) => void;
  clearFavorites: () => void;
  history: RecentWatchItem[];
  recordWatch: (channel: Channel) => void;
  clearHistory: () => void;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  player: PlayerState | null;
  playChannel: (channel: Channel, playlist?: Channel[]) => void;
  closePlayer: () => void;
  switchPlayerChannel: (channel: Channel) => void;
  homeScreenChannel: Channel | null;
  openAddToHomeScreen: (channel: Channel) => void;
  closeAddToHomeScreen: () => void;
  canNativeInstall: boolean;
  isStandalone: boolean;
  installModalOpen: boolean;
  setInstallModalOpen: (open: boolean) => void;
  promptNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  health: HealthStatus | null;
  refreshHealth: () => Promise<void>;
  triggerCatalogRefresh: () => Promise<void>;
  clearAllServerCache: () => Promise<void>;
  catalogVersion: number;
  isSyncing: boolean;
  isOnline: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

function buildDefaultLiveFilters(settings: AppSettings): LiveFilterState {
  return {
    country: settings.defaultCountry || 'all',
    category: settings.defaultCategory || 'all',
    kerala: false,
    language: 'all',
    q: '',
    sort: 'recommended'
  };
}

function isUnknownRoutePath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = stripAppBase(window.location.pathname);
  if (p === '' || p === '/' || p === '/index.html') return false;
  if (p.startsWith('/channel/') && p.length > '/channel/'.length) return false;
  return true;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [favorites, setFavorites] = useState<Channel[]>(() => loadFavorites());
  const [history, setHistory] = useState<RecentWatchItem[]>(() => loadHistory());
  const [page, setPage] = useState<NavPage>('home');
  const [isNotFound, setIsNotFound] = useState<boolean>(() => isUnknownRoutePath());
  const [, setPageHistory] = useState<NavPage[]>(['home']);
  const [liveFilters, setLiveFilters] = useState<LiveFilterState>(() =>
    buildDefaultLiveFilters(loadSettings())
  );
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [homeScreenChannel, setHomeScreenChannel] = useState<Channel | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  });
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Apply selected theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const onPopState = () => setIsNotFound(isUnknownRoutePath());
    window.addEventListener('popstate', onPopState);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const status = await fetchHealth();
      setHealth(status);
    } catch {
      // Handled by page-level API calls
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = setInterval(() => {
      void refreshHealth();
    }, 30000);
    return () => clearInterval(timer);
  }, [refreshHealth]);

  const navigate = useCallback((target: NavPage, filters?: Partial<LiveFilterState>) => {
    setIsNotFound(false);
    restoreDefaultManifestMetadata();
    if (typeof window !== 'undefined' && stripAppBase(window.location.pathname) !== '/') {
      window.history.replaceState({}, '', `${getAppBase()}${window.location.search}`);
    }
    setPage(target);
    setPageHistory((prev) => {
      if (prev[prev.length - 1] === target) return prev;
      return [...prev.slice(-15), target];
    });
    if (filters) {
      setLiveFilters((prev) => ({
        ...prev,
        country: filters.country ?? 'all',
        category: filters.category ?? 'all',
        kerala: filters.kerala ?? false,
        language: filters.language ?? 'all',
        q: filters.q ?? '',
        sort: filters.sort ?? prev.sort
      }));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goBack = useCallback(() => {
    if (player) {
      setPlayer(null);
      return;
    }
    if (isNotFound) {
      setIsNotFound(false);
      if (typeof window !== 'undefined' && stripAppBase(window.location.pathname) !== '/') {
        window.history.replaceState({}, '', `${getAppBase()}${window.location.search}`);
      }
      setPage('home');
      return;
    }
    setPageHistory((prev) => {
      if (prev.length <= 1) {
        setPage('home');
        return ['home'];
      }
      const next = prev.slice(0, -1);
      setPage(next[next.length - 1]);
      return next;
    });
  }, [player, isNotFound]);

  const favoriteIds = useMemo(() => new Set(favorites.map((c) => c.id)), [favorites]);

  const isFavorite = useCallback((id: string) => favoriteIds.has(id), [favoriteIds]);

  const toggleFavorite = useCallback((channel: Channel) => {
    setFavorites((prev) => {
      const exists = prev.some((c) => c.id === channel.id);
      const next = exists
        ? prev.filter((c) => c.id !== channel.id)
        : [{ ...channel, isFavorite: true }, ...prev];
      saveFavorites(next);
      return next;
    });
  }, []);

  const clearFavorites = useCallback(() => {
    setFavorites([]);
    saveFavorites([]);
  }, []);

  const recordWatch = useCallback((channel: Channel) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.channel.id !== channel.id);
      const next = [{ channel, watchedAt: Date.now() }, ...filtered].slice(0, 60);
      saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    saveHistory([]);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const playChannel = useCallback(
    (channel: Channel, playlist?: Channel[]) => {
      recordWatch(channel);
      setPlayer({
        channel,
        playlist: playlist && playlist.length > 0 ? playlist : [channel]
      });
    },
    [recordWatch]
  );

  const switchPlayerChannel = useCallback(
    (channel: Channel) => {
      recordWatch(channel);
      setPlayer((prev) =>
        prev ? { ...prev, channel } : { channel, playlist: [channel] }
      );
    },
    [recordWatch]
  );

  const closePlayer = useCallback(() => {
    setPlayer(null);
    if (typeof window !== 'undefined') {
      const stripped = stripAppBase(window.location.pathname);
      const hasChannelParam = new URLSearchParams(window.location.search).has('channel');
      if (stripped.startsWith('/channel/') || hasChannelParam) {
        window.history.replaceState({}, '', getAppBase());
        restoreDefaultManifestMetadata();
      }
    }
  }, []);

  const openAddToHomeScreen = useCallback((channel: Channel) => {
    setHomeScreenChannel(channel);
  }, []);

  const closeAddToHomeScreen = useCallback(() => {
    setHomeScreenChannel(null);
  }, []);

  const promptNativeInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredInstallPrompt) return 'unavailable';
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }, [deferredInstallPrompt]);

  // Handle shortcut launches (?page=live|malayalam|sports or /channel/:id) cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pageParam = params.get('page');
    if (pageParam === 'live') {
      navigate('live');
    } else if (pageParam === 'malayalam') {
      navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' });
    } else if (pageParam === 'sports') {
      navigate('sports');
    }

    const path = stripAppBase(window.location.pathname);
    let channelId: string | null = null;
    if (path.startsWith('/channel/') && path.length > '/channel/'.length) {
      try {
        channelId = decodeURIComponent(path.slice('/channel/'.length).replace(/\/+$/, ''));
      } catch {
        channelId = path.slice('/channel/'.length);
      }
    } else if (params.get('channel')) {
      channelId = params.get('channel');
    }

    if (channelId) {
      void fetchChannelDetails(channelId)
        .then(({ channel, suggestions }) => {
          playChannel(channel, [channel, ...suggestions]);
        })
        .catch(() => {
          setIsNotFound(true);
        });
    }
  }, [navigate, playChannel]);

  const triggerCatalogRefresh = useCallback(async () => {
    setIsSyncing(true);
    try {
      await refreshCatalog();
      clearFailedLogoCache();
      await refreshHealth();
      setCatalogVersion((v) => v + 1);
    } finally {
      setIsSyncing(false);
    }
  }, [refreshHealth]);

  const clearAllServerCache = useCallback(async () => {
    setIsSyncing(true);
    try {
      await clearServerCache();
      clearFailedLogoCache();
      await refreshCatalog();
      await refreshHealth();
      setCatalogVersion((v) => v + 1);
    } finally {
      setIsSyncing(false);
    }
  }, [refreshHealth]);

  const value: AppContextValue = {
    page,
    isNotFound,
    navigate,
    goBack,
    liveFilters,
    setLiveFilters,
    favorites,
    favoriteIds,
    isFavorite,
    toggleFavorite,
    clearFavorites,
    history,
    recordWatch,
    clearHistory,
    settings,
    updateSettings,
    player,
    playChannel,
    closePlayer,
    switchPlayerChannel,
    homeScreenChannel,
    openAddToHomeScreen,
    closeAddToHomeScreen,
    canNativeInstall: Boolean(deferredInstallPrompt),
    isStandalone,
    installModalOpen,
    setInstallModalOpen,
    promptNativeInstall,
    health,
    refreshHealth,
    triggerCatalogRefresh,
    clearAllServerCache,
    catalogVersion,
    isSyncing,
    isOnline
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
