import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearFailedLogoCache } from '../components/ChannelLogo';
import {
  clearServerCache,
  fetchHealth,
  refreshCatalog
} from '../services/api';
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
  const p = window.location.pathname;
  return p !== '' && p !== '/' && p !== '/index.html';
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
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('popstate', onPopState);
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
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState({}, '', `/${window.location.search}`);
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
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', `/${window.location.search}`);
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
  }, []);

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
