import { useEffect, useState } from 'react';
import { getChannelLogoUrl } from '../services/api';
import type { Channel } from '../types/tv';

const failedLogoIds = new Set<string>();

export function clearFailedLogoCache() {
  failedLogoIds.clear();
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'TV';
}

interface ChannelLogoProps {
  channel: Pick<Channel, 'id' | 'name' | 'hasLogo' | 'logo'>;
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'hero';
}

export function ChannelLogo({ channel, className = '', size = 'md' }: ChannelLogoProps) {
  const logoSrc = getChannelLogoUrl(channel);
  const [failed, setFailed] = useState(() => !logoSrc || failedLogoIds.has(channel.id));

  useEffect(() => {
    setFailed(!logoSrc || failedLogoIds.has(channel.id));
  }, [channel.id, logoSrc]);

  const showFallback = failed || !logoSrc;
  const initials = getInitials(channel.name);

  const textSize =
    size === 'hero'
      ? 'text-xl'
      : size === 'lg'
        ? 'text-lg'
        : size === 'sm'
          ? 'text-[11px]'
          : 'text-sm';

  if (showFallback) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg bg-white/[0.1] border border-white/[0.16] text-white/90 font-display font-semibold tracking-wider select-none ${textSize} ${className}`}
        aria-hidden="true"
      >
        {initials}
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center overflow-hidden ${className}`}>
      <img
        src={logoSrc}
        alt={`${channel.name} logo`}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
        onError={() => {
          failedLogoIds.add(channel.id);
          setFailed(true);
        }}
      />
    </div>
  );
}
