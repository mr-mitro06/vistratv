import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Home,
  LifeBuoy,
  Radio,
  RefreshCw,
  Search,
  Settings
} from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';

export function NotFoundPage() {
  const { navigate, goBack, health, isOnline, refreshHealth } = useApp();
  const [query, setQuery] = useState('');
  const [supportOpen, setSupportOpen] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const missingPath =
    typeof window !== 'undefined' ? window.location.pathname : '/unknown';

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (cleaned) {
      navigate('live', { q: cleaned });
    } else {
      navigate('search');
    }
  };

  const handleDiagnosticsCheck = async () => {
    setCheckingHealth(true);
    try {
      await refreshHealth();
    } finally {
      setCheckingHealth(false);
    }
  };

  return (
    <main className="px-4 md:px-6 py-10 pb-28 md:pb-16 min-h-[calc(100vh-11rem)] flex items-center justify-center">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        aria-labelledby="not-found-title"
        className="w-full max-w-2xl liquid-glass-elevated rounded-[28px] p-6 sm:p-9 text-center space-y-6 relative overflow-hidden"
      >
        {/* Subtle Decorative Broadcast Screen Illustration (not load-bearing) */}
        <div className="flex justify-center" aria-hidden="true">
          <div className="relative w-36 h-24 rounded-2xl liquid-glass-card flex flex-col items-center justify-center overflow-hidden">
            <svg
              viewBox="0 0 144 96"
              fill="none"
              className="w-full h-full opacity-90"
              focusable="false"
            >
              <rect
                x="14"
                y="14"
                width="116"
                height="68"
                rx="12"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1.5"
              />
              <path
                d="M28 54 H44 L51 39 L59 61 L67 34 L75 58 L82 47 L89 54 H116"
                stroke="rgba(255,255,255,0.72)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="30" cy="27" r="2.5" fill="rgba(255,255,255,0.65)" />
              <line
                x1="56"
                y1="88"
                x2="88"
                y2="88"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="absolute top-2.5 right-3.5 text-[9px] font-mono tracking-widest uppercase text-white/55">
              404
            </span>
          </div>
        </div>

        {/* Copy */}
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full pill-capsule text-[11px] font-semibold uppercase tracking-wider text-white/80">
            Error 404 · Page Off Air
          </span>
          <h1
            id="not-found-title"
            className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight"
          >
            We couldn&apos;t tune into that page
          </h1>
          <p className="text-sm sm:text-base text-white/65 max-w-lg mx-auto leading-relaxed">
            <code className="px-1.5 py-0.5 rounded bg-white/[0.08] text-xs font-mono text-white/85 break-all">
              {missingPath}
            </code>{' '}
            has moved, expired, or never went live. Jump back home, search for a channel, or open local support details.
          </p>
        </div>

        {/* Channel Search Field */}
        <form onSubmit={handleSearch} className="max-w-md mx-auto">
          <label htmlFor="not-found-search" className="sr-only">
            Search live television channels
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-white/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="not-found-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search channels, countries, sports…"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-full bg-black/45 border border-white/[0.16] text-sm text-white placeholder:text-white/45 focus:outline-none focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 focus:border-white/45 transition-colors"
              />
            </div>
            <button
              type="submit"
              data-tv-focusable="true"
              className="min-h-[44px] px-5 rounded-full glass-pill-idle text-sm font-semibold transition-all hover:scale-[1.01] active:scale-95 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer shrink-0"
            >
              Search TV
            </button>
          </div>
        </form>

        {/* Primary & Support Actions */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('home')}
            className="min-h-[44px] px-6 py-2.5 rounded-full glass-pill-active text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all hover:opacity-95 active:scale-95 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Go Home</span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('live')}
            className="min-h-[44px] px-5 py-2.5 rounded-full glass-pill-idle text-sm font-medium inline-flex items-center justify-center gap-2 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            <span>Browse Live TV</span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            aria-expanded={supportOpen}
            onClick={() => setSupportOpen((v) => !v)}
            className="min-h-[44px] px-5 py-2.5 rounded-full glass-pill-idle text-sm font-medium inline-flex items-center justify-center gap-2 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer"
          >
            <LifeBuoy className="w-4 h-4" />
            <span>Contact Support</span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={goBack}
            className="min-h-[44px] px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] text-sm font-medium text-white/85 inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {/* Inline Support & Local Diagnostics Drawer */}
        {supportOpen && (
          <div className="mt-2 p-4 sm:p-5 rounded-2xl bg-black/45 border border-white/[0.14] text-left space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-white/80" />
                <span>Local Support & Diagnostics</span>
              </div>
              <span className="text-xs text-white/60">
                Network: {isOnline ? 'Online' : 'Offline'} ·{' '}
                {health?.ok
                  ? `${health.channelCount.toLocaleString()} channels indexed`
                  : 'Server check needed'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              VISTRA TV runs locally on this Windows device. If a route or channel link fails, verify your local server is active via{' '}
              <code className="px-1 py-0.5 rounded bg-white/10 text-white">start.bat</code>, refresh the catalog in Settings, or add a custom stream source.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleDiagnosticsCheck}
                disabled={checkingHealth}
                className="min-h-[40px] px-4 rounded-full glass-pill-active text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
                Run Health Check
              </button>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="min-h-[40px] px-4 rounded-full glass-pill-idle text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Open Settings
              </button>
            </div>
          </div>
        )}
      </motion.section>
    </main>
  );
}
