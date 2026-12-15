import { AlertTriangle, RefreshCw, ServerCrash, Tv, WifiOff } from 'lucide-react';
import type { ApiErrorKind } from '../services/api';

interface ErrorStateProps {
  kind?: ApiErrorKind | 'empty';
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export function ErrorState({
  kind = 'unknown',
  title,
  message,
  onRetry,
  retryLabel = 'Try Again',
  secondaryAction
}: ErrorStateProps) {
  const Icon =
    kind === 'offline'
      ? WifiOff
      : kind === 'server_down'
        ? ServerCrash
        : kind === 'empty'
          ? Tv
          : AlertTriangle;

  return (
    <div className="w-full max-w-lg mx-auto my-10 p-7 rounded-3xl liquid-glass-elevated text-center">
      <div className="w-12 h-12 mx-auto mb-4 rounded-2xl bg-white/[0.1] border border-white/[0.16] flex items-center justify-center text-white">
        <Icon className="w-6 h-6" />
      </div>
      <h2 className="font-display text-xl font-bold text-white mb-2">{title}</h2>
      <p className="text-xs md:text-sm text-white/65 leading-relaxed mb-5">{message}</p>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <button
            type="button"
            data-tv-focusable="true"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0B0D12] font-semibold text-xs md:text-sm transition-transform active:scale-95 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {retryLabel}
          </button>
        )}
        {secondaryAction && (
          <button
            type="button"
            data-tv-focusable="true"
            onClick={secondaryAction.onClick}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full liquid-glass text-white font-semibold text-xs md:text-sm cursor-pointer"
          >
            {secondaryAction.label}
          </button>
        )}
      </div>
    </div>
  );
}
