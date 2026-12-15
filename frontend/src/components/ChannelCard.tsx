import { Copy, Heart, Play, SquarePlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Channel } from '../types/tv';
import { getChannelThumbnail } from '../utils/thumbnails';
import { ChannelLogo } from './ChannelLogo';
import { CountryFlag } from './CountryFlag';

interface ChannelCardProps {
  channel: Channel;
  playlist?: Channel[];
  lastWatchedAt?: number;
  className?: string;
  dataIndex?: number;
  onGridKeyDown?: (e: React.KeyboardEvent, index: number) => void;
  onDuplicate?: (channel: Channel) => void;
}

export function formatRelativeWatchTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  });
}

export function ChannelCard({
  channel,
  playlist,
  lastWatchedAt,
  className = '',
  dataIndex,
  onGridKeyDown,
  onDuplicate
}: ChannelCardProps) {
  const { isFavorite, toggleFavorite, playChannel, openAddToHomeScreen } = useApp();
  const favored = isFavorite(channel.id);
  const thumbnailUrl = getChannelThumbnail(channel);

  return (
    <div
      className={`group relative rounded-2xl liquid-glass-card hover:-translate-y-0.5 overflow-hidden ${className}`}
    >
      <button
        type="button"
        data-tv-focusable="true"
        data-grid-index={dataIndex}
        onClick={() => playChannel(channel, playlist)}
        onKeyDown={(e) => {
          if (onGridKeyDown && dataIndex !== undefined) {
            onGridKeyDown(e, dataIndex);
          }
        }}
        className="w-full text-left block focus:outline-none cursor-pointer"
        aria-label={`Watch ${channel.name} live`}
      >
        {/* Widescreen Visual Preview Thumbnail with Centered Broadcaster Logo */}
        <div className="relative h-[116px] w-full overflow-hidden bg-black/50">
          <img
            src={thumbnailUrl}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover grayscale-[40%] brightness-[0.58] group-hover:brightness-[0.72] group-hover:scale-105 transition-all duration-500"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#090B10]/90 via-[#090B10]/25 to-black/30"
          />

          {/* Top-left LIVE Pill */}
          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/[0.15] text-[10px] font-semibold tracking-wider text-white">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                channel.healthStatus === 'alive' ? 'bg-white shadow-[0_0_6px_white]' : 'bg-white/60'
              }`}
              title={channel.healthStatus === 'alive' ? 'Verified Live Stream' : 'Live Stream'}
            />
            <span>LIVE</span>
          </div>

          {/* Centered Frosted Broadcaster Emblem */}
          <div className="relative z-10 w-full h-full flex items-center justify-center p-4">
            <div className="w-24 h-12 rounded-xl bg-white/[0.12] backdrop-blur-md border border-white/[0.2] px-2.5 py-1.5 flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.4)] group-hover:bg-white/[0.18] transition-colors">
              <ChannelLogo key={channel.id} channel={channel} size="md" className="w-full h-full" />
            </div>
          </div>

          {/* Bottom-left Quality Tag */}
          {channel.quality && (
            <span className="absolute bottom-2 left-2.5 px-1.5 py-0.5 rounded bg-black/65 backdrop-blur-md border border-white/[0.12] text-[10px] font-medium text-white/80">
              {channel.quality}
            </span>
          )}

          {/* Hover Play Pill */}
          <span className="absolute bottom-2 right-2.5 w-7 h-7 rounded-full glass-pill-active opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all flex items-center justify-center">
            <Play className="w-3 h-3 fill-current ml-0.5" />
          </span>
        </div>

        {/* Clean Metadata Footer */}
        <div className="p-3">
          <h3 className="text-[13px] font-semibold text-white truncate">
            {channel.name}
          </h3>
          <p className="text-[11px] text-white/60 truncate mt-0.5">
            {channel.nativeName || channel.language}
          </p>

          <div className="mt-2 pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2 text-[11px] text-white/60">
            <span className="truncate flex items-center gap-1.5">
              <CountryFlag code={channel.countryCode} className="w-3.5 h-2.5" />
              <span className="truncate">{channel.country}</span>
            </span>
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/[0.09] text-white/80 text-[10px] font-medium">
              {lastWatchedAt ? formatRelativeWatchTime(lastWatchedAt) : channel.category}
            </span>
          </div>
        </div>
      </button>

      {/* Top-right Action Buttons */}
      <div className="absolute top-2 right-2 z-20 flex items-center gap-1">
        {onDuplicate && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(channel);
            }}
            title="Duplicate channel"
            aria-label={`Duplicate ${channel.name}`}
            className="w-7 h-7 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.15] opacity-0 group-hover:opacity-100 flex items-center justify-center text-white/75 hover:text-white transition-all cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openAddToHomeScreen(channel);
          }}
          title="Add to Home Screen"
          aria-label={`Add ${channel.name} to Home Screen`}
          className="w-7 h-7 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.15] opacity-90 sm:opacity-0 sm:group-hover:opacity-100 flex items-center justify-center text-white/75 hover:text-white transition-all cursor-pointer"
        >
          <SquarePlus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(channel);
          }}
          aria-label={favored ? `Remove ${channel.name} from Favourites` : `Add ${channel.name} to Favourites`}
          className={`w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer ${
            favored
              ? 'glass-pill-active opacity-100'
              : 'bg-black/55 border-white/[0.15] text-white/75 hover:text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${favored ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
}
