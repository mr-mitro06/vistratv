import { Check, Copy, Download, ExternalLink, Play, Share, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { Channel } from '../types/tv';
import {
  applyChannelManifestMetadata,
  getChannelShortcutPath,
  getChannelSquareIconUrl,
  restoreDefaultManifestMetadata
} from '../utils/pwa';
import { CountryFlag } from './CountryFlag';

interface AddToHomeScreenModalProps {
  channel: Channel;
  onClose: () => void;
}

export function AddToHomeScreenModal({ channel, onClose }: AddToHomeScreenModalProps) {
  const { canNativeInstall, promptNativeInstall, playChannel } = useApp();
  const [copied, setCopied] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const shortcutPath = getChannelShortcutPath(channel.id);
  const shortcutUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${shortcutPath}` : shortcutPath;
  const squareIconUrl = getChannelSquareIconUrl(channel, 192);

  // Switch active document manifest + title to this channel while the shortcut dialog is active
  // so Chrome/Edge/Safari immediately bind the channel icon & channel name when "Install" / "Add to Home Screen" is chosen.
  useEffect(() => {
    const prevFull = window.location.pathname + window.location.search;
    applyChannelManifestMetadata(channel);
    if (prevFull !== shortcutPath) {
      window.history.replaceState({}, '', shortcutPath);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const curFull = window.location.pathname + window.location.search;
      if (curFull === shortcutPath && !prevFull.includes('/channel/') && !prevFull.includes('channel=')) {
        window.history.replaceState({}, '', prevFull || (import.meta.env.BASE_URL || '/'));
        restoreDefaultAppIfNeeded();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id]);

  function restoreDefaultAppIfNeeded() {
    restoreDefaultManifestMetadata();
  }

  const handleInstallShortcut = async () => {
    applyChannelManifestMetadata(channel);
    const result = await promptNativeInstall();
    if (result === 'accepted') {
      setInstallFeedback(`"${channel.name}" shortcut added cleanly.`);
    } else if (result === 'dismissed') {
      setInstallFeedback('Install prompt dismissed. You can install anytime from the address bar.');
    } else {
      setInstallFeedback(
        'Use Chrome Menu -> "Cast, save, and share" -> "Install page as app" (or iOS Share -> "Add to Home Screen").'
      );
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shortcutUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures on non-HTTPS origins
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label={`Add ${channel.name} to Home Screen`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-elevated w-full max-w-lg rounded-[28px] p-5 sm:p-7 text-white relative space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] border border-white/[0.14] text-xs font-medium text-white/80 mb-2">
              <Smartphone className="w-3.5 h-3.5" />
              Direct Home Screen Shortcut
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Add {channel.name}
            </h2>
            <p className="text-xs sm:text-sm text-white/60 mt-1">
              Creates a standalone app shortcut using this channel&apos;s icon and name that starts streaming directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add to Home Screen dialog"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Authentic Home Screen Tile Preview */}
        <div className="liquid-glass-card rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-5">
          <div className="flex flex-col items-center gap-2 shrink-0">
            <img
              src={squareIconUrl}
              alt={`${channel.name} home screen icon`}
              className="w-20 h-20 rounded-[22px] border border-white/25 shadow-[0_12px_28px_rgba(0,0,0,0.55)] object-cover"
            />
            <span className="text-xs font-medium text-white/95 max-w-[116px] truncate text-center">
              {channel.name}
            </span>
          </div>

          <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs text-white/65">
              <CountryFlag code={channel.countryCode} className="w-3.5 h-2.5" />
              <span>
                {channel.country} · {channel.category}
              </span>
            </div>
            <p className="text-xs text-white/65 leading-relaxed">
              Manifest &amp; icon active at <code className="px-1.5 py-0.5 rounded bg-black/50 text-white/90 font-mono text-[11px]">{shortcutPath}</code>. Launching this shortcut auto-plays live immediately.
            </p>
          </div>
        </div>

        {installFeedback && (
          <div className="p-3 rounded-2xl bg-white/[0.08] border border-white/[0.18] text-xs text-white/90 leading-relaxed">
            {installFeedback}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleInstallShortcut()}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full glass-pill-active text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-95"
          >
            <Download className="w-4 h-4" />
            <span>
              {canNativeInstall ? `Install "${channel.name}"` : 'Add to Home Screen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              playChannel(channel, [channel]);
            }}
            className="min-h-[44px] px-4 py-2.5 rounded-full glass-pill-idle text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Watch Now</span>
          </button>
        </div>

        {/* Browser Instructions & Copy Shortcut */}
        <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.1] space-y-2.5 text-xs text-white/65">
          <div className="flex items-start gap-2">
            <Share className="w-3.5 h-3.5 text-white/80 mt-0.5 shrink-0" />
            <span>
              <strong className="text-white/90">Chrome / Edge:</strong> Click the address bar Install button or browser menu <span className="text-white/85">→ Install &quot;{channel.name}&quot;</span> / <span className="text-white/85">Add to home screen</span>.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ExternalLink className="w-3.5 h-3.5 text-white/80 mt-0.5 shrink-0" />
            <span>
              <strong className="text-white/90">iPhone / iPad Safari:</strong> Open this URL, tap <span className="text-white/85">Share → Add to Home Screen</span>.
            </span>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <code className="flex-1 min-w-0 truncate px-3 py-1.5 rounded-xl bg-black/50 border border-white/[0.1] font-mono text-[11px] text-white/80">
              {shortcutUrl}
            </code>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
