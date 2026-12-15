import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Heart, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { Channel } from '../types/tv';
import { getChannelThumbnail } from '../utils/thumbnails';
import { ChannelLogo } from './ChannelLogo';
import { CountryFlag } from './CountryFlag';

interface HeroBannerProps {
  channels: Channel[];
  totalChannels: number;
}

export function HeroBanner({ channels, totalChannels }: HeroBannerProps) {
  const { playChannel, isFavorite, toggleFavorite } = useApp();
  const [pairOffset, setPairOffset] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeChannels = channels.length > 0 ? channels : [];
  const primary = safeChannels[pairOffset % Math.max(1, safeChannels.length)];
  const secondary =
    safeChannels.length > 1
      ? safeChannels[(pairOffset + 1) % safeChannels.length]
      : undefined;

  useEffect(() => {
    if (safeChannels.length <= 2 || paused) return;
    const timer = setInterval(() => {
      setPairOffset((i) => (i + 2) % safeChannels.length);
    }, 11000);
    return () => clearInterval(timer);
  }, [safeChannels.length, paused]);

  if (!primary) return null;

  const cards = secondary ? [primary, secondary] : [primary];

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="px-4 md:px-6 space-y-3"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((ch, slot) => {
          const favored = isFavorite(ch.id);
          const backdropUrl = getChannelThumbnail(ch);
          return (
            <AnimatePresence mode="wait" key={`${slot}-${ch.id}`}>
              <motion.article
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="group relative min-h-[225px] md:min-h-[260px] landscape:max-md:min-h-[185px] rounded-2xl overflow-hidden liquid-glass-card p-5 md:p-6 flex flex-col justify-between"
              >
                {/* Photographic Broadcast Thumbnail Backdrop */}
                <img
                  src={backdropUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover grayscale-[35%] contrast-110 brightness-[0.55] group-hover:scale-105 group-hover:brightness-[0.68] transition-all duration-700 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#090B10]/92 via-[#090B10]/65 to-[#090B10]/25 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#090B10]/85 via-transparent to-black/25 pointer-events-none"
                />

                {/* Top row: country + language + LIVE capsule */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/[0.15] text-xs text-white/85 truncate max-w-[75%]">
                    <CountryFlag code={ch.countryCode} className="w-3.5 h-2.5" />
                    <span className="truncate">
                      {ch.country} · {ch.language}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full pill-capsule text-[10px] font-semibold tracking-wider text-white shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    LIVE
                  </span>
                </div>

                {/* Middle / Bottom: Left Title + Right Official Broadcaster Logo Stage */}
                <div className="relative z-10 mt-6 flex items-end justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wider text-white/60">
                        {ch.category}
                        {ch.quality ? ` · ${ch.quality}` : ''}
                      </p>
                      <h2 className="font-display text-xl sm:text-2xl md:text-[28px] font-bold text-white tracking-tight truncate mt-0.5 drop-shadow-sm">
                        {ch.name}
                      </h2>
                      {ch.nativeName && (
                        <p className="text-xs text-white/70 truncate mt-0.5">{ch.nativeName}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => playChannel(ch, safeChannels)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full glass-pill-active hover:opacity-95 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Watch Live</span>
                      </button>

                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => toggleFavorite(ch)}
                        aria-label={favored ? 'Remove from Favourites' : 'Add to Favourites'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                          favored ? 'glass-pill-active' : 'glass-pill-idle'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${favored ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Crisp Translucent Logo Showcase Card */}
                  <div
                    onClick={() => playChannel(ch, safeChannels)}
                    role="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hidden sm:flex w-28 h-20 md:w-32 md:h-22 rounded-2xl bg-white/[0.12] backdrop-blur-xl border border-white/[0.22] p-3 items-center justify-center shrink-0 shadow-[0_14px_30px_rgba(0,0,0,0.45)] group-hover:bg-white/[0.18] transition-colors cursor-pointer"
                  >
                    <ChannelLogo key={ch.id} channel={ch} size="hero" className="w-full h-full" />
                  </div>
                </div>
              </motion.article>
            </AnimatePresence>
          );
        })}
      </div>

      {/* Subtle rotation controls */}
      {safeChannels.length > 2 && (
        <div className="flex items-center justify-between text-[11px] text-white/55 px-0.5">
          <span>{totalChannels.toLocaleString()} live channels available</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() =>
                setPairOffset((i) => (i - 2 + safeChannels.length) % safeChannels.length)
              }
              aria-label="Previous featured channels"
              className="w-7 h-7 rounded-full glass-pill-idle flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => setPairOffset((i) => (i + 2) % safeChannels.length)}
              aria-label="Next featured channels"
              className="w-7 h-7 rounded-full glass-pill-idle flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
