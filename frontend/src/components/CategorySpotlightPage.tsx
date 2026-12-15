import { Play, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';
import type { Channel } from '../types/tv';
import { matchesChannelQuery } from '../utils/channelSearch';
import { getCategoryThumbnail } from '../utils/thumbnails';
import { ChannelLogo } from './ChannelLogo';
import { CountryFlag } from './CountryFlag';
import { ErrorState } from './ErrorState';
import { VirtualizedChannelGrid } from './VirtualizedChannelGrid';

interface QuickChip {
  id: string;
  label: string;
  match: (ch: Channel) => boolean;
}

interface CategorySpotlightPageProps {
  title: string;
  subtitle: string;
  badgeText: string;
  accentGradient: string;
  icon: React.ReactNode;
  baseFilter: (ch: Channel) => boolean;
  quickChips: QuickChip[];
  searchPlaceholder: string;
}

export function CategorySpotlightPage({
  title,
  subtitle,
  badgeText,
  accentGradient,
  icon,
  baseFilter,
  quickChips,
  searchPlaceholder
}: CategorySpotlightPageProps) {
  const { playChannel, favoriteIds, settings } = useApp();
  const { channels, loading, error, reload } = useCatalog();
  const [activeChip, setActiveChip] = useState<string>('all');
  const [query, setQuery] = useState('');

  const categoryChannels = useMemo(() => {
    const base = channels.filter(baseFilter);
    if (!settings.boostFavorites || favoriteIds.size === 0) return base;
    return [
      ...base.filter((c) => favoriteIds.has(c.id)),
      ...base.filter((c) => !favoriteIds.has(c.id))
    ];
  }, [channels, baseFilter, settings.boostFavorites, favoriteIds]);

  const filteredChannels = useMemo(() => {
    const chip = quickChips.find((q) => q.id === activeChip);
    const afterChip = chip ? categoryChannels.filter(chip.match) : categoryChannels;
    if (!query.trim()) return afterChip;
    return afterChip.filter((ch) => matchesChannelQuery(ch, query));
  }, [categoryChannels, quickChips, activeChip, query]);

  const featured = useMemo(
    () => categoryChannels.find((c) => c.hasLogo) || categoryChannels[0],
    [categoryChannels]
  );

  if (loading && channels.length === 0) {
    return (
      <div className="max-w-[1680px] mx-auto px-3 md:px-6 lg:px-10 pt-20 pb-24 space-y-6 animate-pulse">
        <div className="h-44 rounded-3xl liquid-glass" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white/[0.04]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && channels.length === 0) {
    return (
      <div className="px-4 pt-24 pb-24">
        <ErrorState
          kind={error.kind}
          title={`${title} Unavailable`}
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-5">
      {/* Spotlight Header */}
      <section
        className="relative rounded-2xl overflow-hidden liquid-glass p-5 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
        style={{ backgroundImage: accentGradient }}
      >
        <img
          src={getCategoryThumbnail(badgeText)}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover grayscale-[40%] brightness-[0.45] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#090B10]/92 via-[#090B10]/70 to-black/35 pointer-events-none"
        />

        <div className="relative z-10 space-y-2 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full pill-capsule text-[11px] font-semibold uppercase tracking-wider text-white">
            {icon}
            {badgeText}
          </span>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
            {title}
          </h1>
          <p className="text-xs md:text-sm text-white/65">
            {subtitle} · {categoryChannels.length.toLocaleString()} live channels
          </p>
        </div>

        {featured && (
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => playChannel(featured, filteredChannels)}
            className="relative z-10 p-3.5 rounded-2xl liquid-glass-card flex items-center gap-3 text-left shrink-0 cursor-pointer max-w-sm"
          >
            <div className="w-12 h-12 rounded-xl bg-white/[0.14] border border-white/[0.2] p-1.5 flex items-center justify-center shrink-0">
              <ChannelLogo key={featured.id} channel={featured} size="sm" className="w-full h-full" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>Live Spotlight</span>
              </div>
              <div className="font-display text-sm font-bold text-white truncate">
                {featured.name}
              </div>
              <div className="text-[11px] text-white/65 flex items-center gap-1.5 mt-0.5">
                <CountryFlag code={featured.countryCode} className="w-3.5 h-2.5" />
                <span className="truncate">{featured.country}</span>
              </div>
            </div>
            <span className="w-8 h-8 rounded-full glass-pill-active flex items-center justify-center shrink-0">
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </span>
          </button>
        )}
      </section>

      {/* Filter Bar + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setActiveChip('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
              activeChip === 'all' ? 'glass-pill-active' : 'glass-pill-idle'
            }`}
          >
            All ({categoryChannels.length})
          </button>
          {quickChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => setActiveChip(chip.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                activeChip === chip.id ? 'glass-pill-active' : 'glass-pill-idle'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-white/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full h-10 pl-10 pr-9 rounded-full liquid-glass text-xs md:text-sm text-white placeholder-white/45 focus:outline-none focus:border-white/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear filter"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {filteredChannels.length === 0 ? (
        <ErrorState
          kind="empty"
          title={`No ${title} Found`}
          message="No channels match your current filter."
          onRetry={() => {
            setActiveChip('all');
            setQuery('');
          }}
          retryLabel={`Show All ${title}`}
        />
      ) : (
        <VirtualizedChannelGrid channels={filteredChannels} />
      )}
    </main>
  );
}
