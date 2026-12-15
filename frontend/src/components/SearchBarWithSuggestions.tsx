import { Play, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Channel } from '../types/tv';
import { matchesChannelQuery } from '../utils/channelSearch';
import { ChannelLogo } from './ChannelLogo';
import { CountryFlag } from './CountryFlag';

interface SearchBarWithSuggestionsProps {
  value: string;
  onChange: (value: string) => void;
  channels: Channel[];
  onSelectChannel: (channel: Channel) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function SearchBarWithSuggestions({
  value,
  onChange,
  channels,
  onSelectChannel,
  placeholder = 'Search channels, countries, languages, or categories…',
  autoFocus = false,
  inputRef: externalRef
}: SearchBarWithSuggestionsProps) {
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef || internalRef;
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);

  const suggestions = useMemo(() => {
    const q = value.trim();
    if (q.length < 1) return [];
    const matches: Channel[] = [];
    for (const ch of channels) {
      if (matchesChannelQuery(ch, q)) {
        matches.push(ch);
        if (matches.length >= 8) break;
      }
    }
    return matches;
  }, [channels, value]);

  useEffect(() => {
    setHighlightIdx(-1);
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) {
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(suggestions.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(-1, i - 1));
    } else if (e.key === 'Enter' && highlightIdx >= 0) {
      e.preventDefault();
      const chosen = suggestions[highlightIdx];
      if (chosen) {
        setOpen(false);
        onSelectChannel(chosen);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-5 h-5 text-[#A6ADBB] absolute left-4 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={value}
          autoFocus={autoFocus}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search live TV channels"
          className="w-full h-11 pl-11 pr-10 rounded-full liquid-glass text-white placeholder-white/45 text-sm focus:border-white/40 focus:outline-none transition-all"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-3 w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-[#A6ADBB] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <div
          role="listbox"
          aria-label="Channel suggestions"
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-2xl liquid-glass-elevated overflow-hidden"
        >
          {suggestions.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              role="option"
              aria-selected={idx === highlightIdx}
              onMouseDown={(e) => {
                e.preventDefault();
                setOpen(false);
                onSelectChannel(ch);
              }}
              className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                idx === highlightIdx ? 'bg-white/[0.14]' : 'hover:bg-white/[0.06]'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-black/60 border border-white/[0.1] p-1 shrink-0 flex items-center justify-center">
                <ChannelLogo channel={ch} size="sm" className="w-full h-full" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white truncate">
                  {ch.name}{' '}
                  {ch.nativeName && (
                    <span className="text-xs font-normal text-white/60 ml-1.5">
                      {ch.nativeName}
                    </span>
                  )}
                </div>
                <div className="text-xs text-white/55 truncate flex items-center gap-1.5 mt-0.5">
                  <CountryFlag code={ch.countryCode} className="w-3.5 h-2.5" />
                  <span>
                    {ch.country} · {ch.language} · {ch.category}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#0B0D12] text-xs font-semibold">
                <Play className="w-3 h-3 fill-current" />
                Watch
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
