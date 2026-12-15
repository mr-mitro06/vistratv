import { MapPin, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CountryFlag } from '../components/CountryFlag';
import { ErrorState } from '../components/ErrorState';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';

export function CountriesPage() {
  const { navigate } = useApp();
  const { countries, loading, error, reload } = useCatalog();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? countries.filter(
          (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
        )
      : countries;

    // Give India & major hubs natural visibility when unfiltered
    if (!q) {
      const pinOrder = ['IN', 'US', 'GB', 'AE', 'CA', 'AU'];
      const pinned = pinOrder
        .map((code) => list.find((c) => c.code === code))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      const rest = list.filter((c) => !pinOrder.includes(c.code));
      return [...pinned, ...rest];
    }
    return list;
  }, [countries, query]);

  if (loading && countries.length === 0) {
    return (
      <div className="max-w-[1680px] mx-auto px-3 md:px-6 lg:px-10 pt-20 pb-24 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 animate-pulse">
        {Array.from({ length: 15 }).map((_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-white/[0.04]" />
        ))}
      </div>
    );
  }

  if (error && countries.length === 0) {
    return (
      <div className="px-4 pt-24 pb-24">
        <ErrorState
          kind={error.kind}
          title="Countries Unavailable"
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
            Countries & Regions
          </h1>
          <p className="text-xs md:text-sm text-white/55 mt-1">
            {countries.length} countries with live television streams
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-white/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a country…"
            aria-label="Filter countries"
            className="w-full h-10 pl-10 pr-4 rounded-full liquid-glass text-sm text-white placeholder-white/45 focus:outline-none focus:border-white/40"
          />
        </div>
      </div>

      {/* Special Kerala Quick Tile */}
      {!query && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('live', { country: 'IN' })}
            className="p-4 rounded-2xl liquid-glass-card text-left flex items-center justify-between cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <CountryFlag code="IN" className="w-9 h-6 rounded" />
              <div>
                <div className="font-display text-lg font-bold text-white">India</div>
                <div className="text-xs text-white/55">
                  {countries.find((c) => c.code === 'IN')?.count.toLocaleString() || 0} live channels
                </div>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full pill-capsule text-white text-xs font-medium">
              Browse
            </span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })}
            className="p-4 rounded-2xl liquid-glass-card text-left flex items-center justify-between cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-white/[0.1] border border-white/[0.16] flex items-center justify-center text-white">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display text-lg font-bold text-white">Kerala / Malayalam</div>
                <div className="text-xs text-white/55">Malayalam & Kerala regional channels</div>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full pill-capsule text-white text-xs font-medium">
              Browse
            </span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {filtered.map((country) => (
          <button
            key={country.code}
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('live', { country: country.code })}
            className="group text-left p-4 rounded-2xl liquid-glass-card cursor-pointer flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <CountryFlag code={country.code} className="w-6 h-4 rounded" />
              <div className="min-w-0">
                <h3 className="font-semibold text-sm text-white truncate">
                  {country.name}
                </h3>
                <p className="text-[11px] text-white/55 mt-0.5">
                  {country.count.toLocaleString()} channel{country.count === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-white/60 bg-white/[0.08] px-2 py-0.5 rounded-full">
              {country.code}
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}
