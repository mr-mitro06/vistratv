import {
  ArrowUpDown,
  Globe,
  LayoutGrid,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sun
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CountryFlag } from '../components/CountryFlag';
import { ErrorState } from '../components/ErrorState';
import { GlassDropdown } from '../components/GlassDropdown';
import { SearchBarWithSuggestions } from '../components/SearchBarWithSuggestions';
import { VirtualizedChannelGrid } from '../components/VirtualizedChannelGrid';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';
import { duplicateChannel } from '../services/api';
import type { Channel } from '../types/tv';
import { matchesChannelQuery } from '../utils/channelSearch';

const CATEGORY_QUICK_CHIPS = [
  'News',
  'Entertainment',
  'Sports',
  'Music',
  'Kids',
  'Movies',
  'Documentary'
];

export function LiveTVPage() {
  const {
    liveFilters,
    setLiveFilters,
    favoriteIds,
    settings,
    playChannel,
    triggerCatalogRefresh
  } = useApp();
  const { channels, countries, categories, loading, error, reload } = useCatalog();
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const availableQuickCategories = useMemo(() => {
    const availableNames = new Set(categories.map((c) => c.name.toLowerCase()));
    return CATEGORY_QUICK_CHIPS.filter((c) => availableNames.has(c.toLowerCase()));
  }, [categories]);

  const filteredChannels = useMemo(() => {
    const q = liveFilters.q.trim();
    const country = liveFilters.country.toLowerCase();
    const category = liveFilters.category.toLowerCase();
    const language = liveFilters.language.toLowerCase();

    let result = channels.filter((ch) => {
      if (verifiedOnly && ch.healthStatus !== 'alive') return false;

      if (country && country !== 'all') {
        if (country === 'other') {
          if (['IN', 'US', 'GB'].includes(ch.countryCode)) return false;
        } else if (
          ch.countryCode.toLowerCase() !== country &&
          ch.country.toLowerCase() !== country
        ) {
          return false;
        }
      }

      if (liveFilters.kerala && !ch.isKerala) return false;

      if (language && language !== 'all') {
        const hasLang =
          ch.language.toLowerCase() === language ||
          ch.languages.some((l) => l.toLowerCase() === language);
        if (!hasLang) return false;
      }

      if (category && category !== 'all') {
        const hasCat =
          ch.category.toLowerCase() === category ||
          ch.categories.some((c) => c.toLowerCase() === category);
        if (!hasCat) return false;
      }

      if (q && !matchesChannelQuery(ch, q)) return false;
      return true;
    });

    if (liveFilters.sort === 'name') {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (liveFilters.sort === 'country') {
      result = [...result].sort(
        (a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)
      );
    }

    if (settings.boostFavorites && favoriteIds.size > 0) {
      const favs: Channel[] = [];
      const rest: Channel[] = [];
      for (const ch of result) {
        if (favoriteIds.has(ch.id)) favs.push(ch);
        else rest.push(ch);
      }
      result = [...favs, ...rest];
    }

    return result;
  }, [channels, liveFilters, verifiedOnly, settings.boostFavorites, favoriteIds]);

  const resetFilters = () => {
    setVerifiedOnly(false);
    setLiveFilters({
      country: 'all',
      category: 'all',
      kerala: false,
      language: 'all',
      q: '',
      sort: 'recommended'
    });
  };

  const handleDuplicate = async (ch: Channel) => {
    try {
      const res = await duplicateChannel(ch.id);
      setToast(`Duplicated "${res.channel.name}"`);
      setTimeout(() => setToast(null), 3000);
      await triggerCatalogRefresh();
    } catch {
      setToast('Unable to duplicate channel.');
      setTimeout(() => setToast(null), 3000);
    }
  };

  if (loading && channels.length === 0) {
    return (
      <div className="px-4 md:px-6 pb-24 space-y-5 animate-pulse">
        <div className="h-12 w-full rounded-full liquid-glass" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && channels.length === 0) {
    return (
      <div className="px-4 py-12">
        <ErrorState
          kind={error.kind}
          title="Live TV Channels Unavailable"
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  const isAllSelected =
    !verifiedOnly &&
    liveFilters.country === 'all' &&
    liveFilters.category === 'all' &&
    !liveFilters.kerala &&
    liveFilters.language === 'all' &&
    !liveFilters.q;

  const chipCls = (active: boolean) =>
    `px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
      active ? 'glass-pill-active' : 'glass-pill-idle'
    }`;

  const selectedCountryLabel =
    liveFilters.country === 'all'
      ? 'All Regions'
      : liveFilters.country === 'other'
        ? 'Other Countries'
        : countries.find((c) => c.code === liveFilters.country)?.name || liveFilters.country;

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-5">
      {toast && (
        <div className="px-4 py-2 rounded-full pill-capsule text-xs text-white w-fit">
          {toast}
        </div>
      )}

      {/* Header + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
            Live Television
          </h1>
          <p className="text-xs text-white/55 mt-0.5">
            {filteredChannels.length.toLocaleString()} live channels
            {liveFilters.kerala ? ' · Kerala / Malayalam' : ''}
            {liveFilters.country !== 'all' && !liveFilters.kerala ? ` · ${selectedCountryLabel}` : ''}
            {liveFilters.category !== 'all' ? ` · ${liveFilters.category}` : ''}
            {verifiedOnly ? ' · Verified live only' : ''}
          </p>
        </div>

        <div className="w-full lg:max-w-md">
          <SearchBarWithSuggestions
            value={liveFilters.q}
            onChange={(q) => setLiveFilters((prev) => ({ ...prev, q }))}
            channels={channels}
            onSelectChannel={(ch) => playChannel(ch, filteredChannels)}
          />
        </div>
      </div>

      {/* Minimal Monochrome Filter Strip + Dark Pill Sort/Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 max-w-full">
          <button type="button" data-tv-focusable="true" onClick={resetFilters} className={chipCls(isAllSelected)}>
            All
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() =>
              setLiveFilters((p) => ({ ...p, country: 'IN', kerala: false, language: 'all' }))
            }
            className={`${chipCls(liveFilters.country === 'IN' && !liveFilters.kerala)} inline-flex items-center gap-1.5`}
          >
            <CountryFlag code="IN" className="w-3.5 h-2.5" />
            <span>India</span>
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() =>
              setLiveFilters((p) => ({
                ...p,
                country: 'IN',
                kerala: true,
                language: 'Malayalam'
              }))
            }
            className={`${chipCls(liveFilters.kerala)} inline-flex items-center gap-1.5`}
          >
            <MapPin className="w-3 h-3" />
            <span>Malayalam</span>
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() =>
              setLiveFilters((p) => ({
                ...p,
                country: 'IN',
                kerala: false,
                language: 'all',
                q: p.q === 'Sun TV Network' ? '' : 'Sun TV Network'
              }))
            }
            className={`${chipCls(liveFilters.q.toLowerCase() === 'sun tv network')} inline-flex items-center gap-1.5`}
          >
            <Sun className="w-3 h-3" />
            <span>Surya & Sun</span>
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`${chipCls(verifiedOnly)} inline-flex items-center gap-1.5`}
            title="Show only streams verified live by the server health checker"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Verified Working</span>
          </button>
          {availableQuickCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              data-tv-focusable="true"
              onClick={() =>
                setLiveFilters((p) => ({
                  ...p,
                  category: p.category.toLowerCase() === cat.toLowerCase() ? 'all' : cat
                }))
              }
              className={chipCls(liveFilters.category.toLowerCase() === cat.toLowerCase())}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Monochrome Dark Pill Dropdown Capsule */}
        <div className="flex flex-wrap items-center gap-1 pill-capsule rounded-full p-1 shrink-0">
          <GlassDropdown
            label={selectedCountryLabel}
            align="right"
            menuWidthClass="w-64"
            icon={<Globe className="w-3.5 h-3.5" />}
            active={liveFilters.country !== 'all'}
            options={[
              {
                id: 'all',
                label: 'All Regions',
                meta: `${channels.length}`,
                active: liveFilters.country === 'all',
                onSelect: () =>
                  setLiveFilters((p) => ({ ...p, country: 'all', kerala: false, language: 'all' }))
              },
              {
                id: 'other',
                label: 'Other Countries',
                active: liveFilters.country === 'other',
                onSelect: () =>
                  setLiveFilters((p) => ({ ...p, country: 'other', kerala: false, language: 'all' }))
              },
              ...countries.slice(0, 60).map((c) => ({
                id: c.code,
                label: c.name,
                meta: String(c.count),
                icon: <CountryFlag code={c.code} className="w-3.5 h-2.5" />,
                active: liveFilters.country === c.code,
                onSelect: () =>
                  setLiveFilters((p) => ({ ...p, country: c.code, kerala: false, language: 'all' }))
              }))
            ]}
          />

          <GlassDropdown
            label={liveFilters.category === 'all' ? 'Category' : liveFilters.category}
            align="right"
            menuWidthClass="w-56"
            icon={<LayoutGrid className="w-3.5 h-3.5" />}
            active={liveFilters.category !== 'all'}
            options={[
              {
                id: 'all',
                label: 'All Categories',
                active: liveFilters.category === 'all',
                onSelect: () => setLiveFilters((p) => ({ ...p, category: 'all' }))
              },
              ...categories.map((cat) => ({
                id: cat.id,
                label: cat.name,
                meta: String(cat.count),
                active: liveFilters.category.toLowerCase() === cat.name.toLowerCase(),
                onSelect: () => setLiveFilters((p) => ({ ...p, category: cat.name }))
              }))
            ]}
          />

          <GlassDropdown
            label={
              liveFilters.sort === 'name'
                ? 'A – Z'
                : liveFilters.sort === 'country'
                  ? 'Country'
                  : 'Sort'
            }
            align="right"
            menuWidthClass="w-44"
            icon={<ArrowUpDown className="w-3.5 h-3.5" />}
            options={[
              {
                id: 'recommended',
                label: 'Recommended',
                active: liveFilters.sort === 'recommended',
                onSelect: () => setLiveFilters((p) => ({ ...p, sort: 'recommended' }))
              },
              {
                id: 'name',
                label: 'Name (A – Z)',
                active: liveFilters.sort === 'name',
                onSelect: () => setLiveFilters((p) => ({ ...p, sort: 'name' }))
              },
              {
                id: 'country',
                label: 'By Country',
                active: liveFilters.sort === 'country',
                onSelect: () => setLiveFilters((p) => ({ ...p, sort: 'country' }))
              }
            ]}
          />

          {!isAllSelected && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-white/80 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Virtualized High-Performance Grid */}
      {filteredChannels.length === 0 ? (
        <ErrorState
          kind="empty"
          title="No Matching Channels"
          message="No live channels match your active filter or search criteria."
          onRetry={resetFilters}
          retryLabel="Show All Channels"
        />
      ) : (
        <VirtualizedChannelGrid channels={filteredChannels} onDuplicate={handleDuplicate} />
      )}
    </main>
  );
}
