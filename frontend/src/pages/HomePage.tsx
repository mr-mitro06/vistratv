import {
  AlertCircle,
  Baby,
  Film,
  Flag,
  LayoutGrid,
  MapPin,
  Music,
  Newspaper,
  RefreshCw,
  Sun,
  Trophy
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChannelRail } from '../components/ChannelRail';
import { ErrorState } from '../components/ErrorState';
import { HeroBanner } from '../components/HeroBanner';
import { useApp } from '../context/AppContext';
import { ApiError, fetchHomeFeed } from '../services/api';
import type { HomeFeedResult } from '../types/tv';

export function HomePage() {
  const { navigate, history, favorites, catalogVersion, triggerCatalogRefresh, isSyncing } = useApp();
  const [feed, setFeed] = useState<HomeFeedResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [selectedStrip, setSelectedStrip] = useState('all');

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHomeFeed();
      setFeed(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err
          : new ApiError('Failed to load live TV catalog.', 'unknown')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed, catalogVersion]);

  const watchTimeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of history) {
      map.set(item.channel.id, item.watchedAt);
    }
    return map;
  }, [history]);

  const continueWatchingChannels = useMemo(
    () => history.map((item) => item.channel),
    [history]
  );

  if (loading && !feed) {
    return (
      <div className="px-4 md:px-6 pb-12 space-y-6 animate-pulse">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-60 rounded-2xl bg-white/[0.06]" />
          <div className="h-60 rounded-2xl bg-white/[0.06]" />
        </div>
        <div className="h-9 w-full rounded-full bg-white/[0.05]" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !feed) {
    return (
      <div className="px-4 py-10">
        <ErrorState
          kind={error.kind}
          title={
            error.kind === 'offline'
              ? 'Internet Unavailable'
              : error.kind === 'server_down'
                ? 'Local VISTRA TV Server Unavailable'
                : 'Channel Directory Unavailable'
          }
          message={
            error.kind === 'server_down'
              ? 'Could not connect to the local backend server. Make sure start.bat launched cleanly and retry.'
              : error.message
          }
          onRetry={loadFeed}
          secondaryAction={
            favorites.length > 0
              ? { label: 'Open Saved Favourites', onClick: () => navigate('favorites') }
              : undefined
          }
        />
      </div>
    );
  }

  if (!feed) return null;

  const stripItems = [
    { id: 'all', label: 'All', icon: LayoutGrid, action: () => setSelectedStrip('all') },
    {
      id: 'india',
      label: `India (${feed.meta.indiaCount})`,
      icon: Flag,
      action: () => navigate('live', { country: 'IN', kerala: false })
    },
    {
      id: 'kerala',
      label: `Kerala (${feed.meta.malayalamCount})`,
      icon: MapPin,
      action: () => navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })
    },
    { id: 'sports', label: 'Sports', icon: Trophy, action: () => navigate('sports') },
    { id: 'kids', label: 'Kids', icon: Baby, action: () => navigate('kids') },
    {
      id: 'news',
      label: 'News',
      icon: Newspaper,
      action: () => navigate('live', { category: 'News' })
    },
    {
      id: 'movies',
      label: 'Movies',
      icon: Film,
      action: () => navigate('live', { category: 'Movies' })
    },
    {
      id: 'music',
      label: 'Music',
      icon: Music,
      action: () => navigate('live', { category: 'Music' })
    },
    {
      id: 'surya',
      label: 'Surya & Sun',
      icon: Sun,
      action: () => navigate('live', { country: 'IN', q: 'Sun TV Network' })
    }
  ];

  return (
    <main className="pb-24 md:pb-10 space-y-2">
      {/* Non-blocking stale cache indicator */}
      {feed.meta.stale && (
        <div className="mx-4 md:mx-6 px-4 py-2.5 rounded-2xl bg-white/[0.08] border border-white/[0.2] flex flex-wrap items-center justify-between gap-3 text-xs text-white/85">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Showing locally cached lineup ({feed.meta.lastError || 'offline'}).
            </span>
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => void triggerCatalogRefresh()}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill-active text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {/* Dual Split Hero (Flix.id / Stitch Obsidian Glass) */}
      <HeroBanner channels={feed.hero} totalChannels={feed.meta.totalChannels} />

      {/* Monochrome Liquid Glass Category Pill Strip */}
      <section aria-label="Quick Categories" className="px-4 md:px-6 pt-1 pb-2">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          {stripItems.map((item) => {
            const Icon = item.icon;
            const active = selectedStrip === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-focusable="true"
                onClick={item.action}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                  active ? 'glass-pill-active' : 'glass-pill-idle'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <ChannelRail
        title="Continue Watching"
        channels={continueWatchingChannels}
        watchTimeMap={watchTimeMap}
        onExploreAll={() => navigate('recent')}
      />

      <ChannelRail
        title="Trending Live Channels"
        channels={feed.sections.popular}
        onExploreAll={() => navigate('live')}
      />

      <ChannelRail
        title="Indian Television"
        channels={feed.sections.india}
        onExploreAll={() => navigate('live', { country: 'IN' })}
      />

      <ChannelRail
        title="Malayalam Channels"
        channels={feed.sections.malayalam}
        onExploreAll={() => navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })}
      />

      <ChannelRail
        title="News Channels"
        channels={feed.sections.news}
        onExploreAll={() => navigate('live', { category: 'News' })}
      />

      <ChannelRail
        title="Entertainment"
        channels={feed.sections.entertainment}
        onExploreAll={() => navigate('live', { category: 'Entertainment' })}
      />

      <ChannelRail
        title="Sports"
        channels={feed.sections.sports}
        onExploreAll={() => navigate('sports')}
      />

      <ChannelRail
        title="Music"
        channels={feed.sections.music}
        onExploreAll={() => navigate('live', { category: 'Music' })}
      />

      <ChannelRail
        title="International Channels"
        channels={feed.sections.international}
        onExploreAll={() => navigate('countries')}
      />

      <ChannelRail
        title="Recently Added"
        channels={feed.sections.recentlyAdded}
        onExploreAll={() => navigate('live')}
      />

      <ChannelRail
        title="Favourites"
        channels={favorites}
        onExploreAll={() => navigate('favorites')}
      />
    </main>
  );
}
