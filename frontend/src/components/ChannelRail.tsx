import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import type { Channel } from '../types/tv';
import { ChannelCard } from './ChannelCard';

interface ChannelRailProps {
  title: string;
  subtitle?: string;
  channels: Channel[];
  onExploreAll?: () => void;
  watchTimeMap?: Map<string, number>;
}

export function ChannelRail({
  title,
  channels,
  onExploreAll,
  watchTimeMap
}: ChannelRailProps) {
  const railRef = useRef<HTMLDivElement>(null);

  if (channels.length === 0) return null;

  const scrollRail = (direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    const distance = Math.max(360, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth'
    });
  };

  return (
    <section className="relative py-2.5">
      <div className="flex items-center justify-between gap-4 mb-2.5 px-4 md:px-6">
        <h2 className="font-display text-base md:text-lg font-semibold text-white tracking-tight">
          {title}
        </h2>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => scrollRail('left')}
            aria-label={`Scroll ${title} left`}
            className="hidden md:flex w-7 h-7 rounded-full liquid-glass items-center justify-center text-white/75 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => scrollRail('right')}
            aria-label={`Scroll ${title} right`}
            className="hidden md:flex w-7 h-7 rounded-full liquid-glass items-center justify-center text-white/75 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          {onExploreAll && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onExploreAll}
              className="px-3 py-1 rounded-full pill-capsule text-[11px] font-medium text-white/80 hover:text-white cursor-pointer"
            >
              See all
            </button>
          )}
        </div>
      </div>

      <div
        ref={railRef}
        className="flex gap-3 overflow-x-auto no-scrollbar px-4 md:px-6 pb-1.5 snap-x snap-mandatory scroll-smooth"
      >
        {channels.map((ch) => (
          <ChannelCard
            key={ch.id}
            channel={ch}
            playlist={channels}
            lastWatchedAt={watchTimeMap?.get(ch.id)}
            className="w-[215px] sm:w-[230px] lg:w-[240px] shrink-0 snap-start"
          />
        ))}
      </div>
    </section>
  );
}
