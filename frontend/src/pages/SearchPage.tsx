import { Sparkles } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ErrorState } from '../components/ErrorState';
import { SearchBarWithSuggestions } from '../components/SearchBarWithSuggestions';
import { VirtualizedChannelGrid } from '../components/VirtualizedChannelGrid';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';
import { matchesChannelQuery } from '../utils/channelSearch';

const QUICK_TOPICS = [
  'Malayalam',
  'Surya TV',
  'Sun TV Network',
  'India',
  'News',
  'Sports',
  'Entertainment',
  'Movies',
  'Music',
  'Kids',
  'Documentary'
];

export function SearchPage() {
  const { playChannel, favoriteIds, settings } = useApp();
  const { channels, loading, error, reload } = useCatalog();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim();
    const base = q
      ? channels.filter((ch) => matchesChannelQuery(ch, q))
      : channels.slice(0, 60);

    if (!settings.boostFavorites || favoriteIds.size === 0) return base;
    return [
      ...base.filter((c) => favoriteIds.has(c.id)),
      ...base.filter((c) => !favoriteIds.has(c.id))
    ];
  }, [channels, query, settings.boostFavorites, favoriteIds]);

  if (loading && channels.length === 0) {
    return (
      <div className="max-w-[1680px] mx-auto px-3 md:px-6 lg:px-10 pt-20 pb-24 space-y-6 animate-pulse">
        <div className="h-12 max-w-2xl rounded-2xl liquid-glass" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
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
          title="Search Unavailable"
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-6">
      <div className="max-w-3xl space-y-4">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
          Search Television
        </h1>
        <SearchBarWithSuggestions
          value={query}
          onChange={setQuery}
          channels={channels}
          autoFocus
          inputRef={inputRef}
          onSelectChannel={(ch) => playChannel(ch, results)}
        />

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs text-white/55 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-white/75" />
            Quick searches:
          </span>
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              data-tv-focusable="true"
              onClick={() => setQuery(topic)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                query.toLowerCase() === topic.toLowerCase()
                  ? 'glass-pill-active'
                  : 'glass-pill-idle'
              }`}
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      <div className="text-sm text-[#A6ADBB]">
        {query.trim()
          ? `${results.length.toLocaleString()} result${results.length === 1 ? '' : 's'} for "${query.trim()}"`
          : `Showing ${results.length} recommended channels · Type to search all ${channels.length.toLocaleString()} broadcasts`}
      </div>

      {results.length === 0 ? (
        <ErrorState
          kind="empty"
          title="No Channels Found"
          message={`We couldn't find any channels matching "${query}". Try searching by country, language (e.g. Malayalam), or category.`}
          onRetry={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
          retryLabel="Clear Search"
        />
      ) : (
        <VirtualizedChannelGrid channels={results} />
      )}
    </main>
  );
}
