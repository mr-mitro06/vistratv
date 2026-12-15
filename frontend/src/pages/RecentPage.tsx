import { Clock, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { ErrorState } from '../components/ErrorState';
import { VirtualizedChannelGrid } from '../components/VirtualizedChannelGrid';
import { useApp } from '../context/AppContext';

export function RecentPage() {
  const { history, clearHistory, navigate } = useApp();

  const channels = useMemo(() => history.map((item) => item.channel), [history]);
  const watchTimeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of history) map.set(item.channel.id, item.watchedAt);
    return map;
  }, [history]);

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-white" />
            Recently Watched
          </h1>
          <p className="text-xs md:text-sm text-white/55 mt-1">
            Your local viewing history stored privately on this device
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            data-tv-focusable="true"
            onClick={clearHistory}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-xs font-semibold text-[#A6ADBB] hover:text-rose-200 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear Viewing History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <ErrorState
          kind="empty"
          title="No Viewing History Yet"
          message="Channels you watch will appear here with their last watched timestamp so you can resume anytime."
          onRetry={() => navigate('live')}
          retryLabel="Browse Live Channels"
        />
      ) : (
        <VirtualizedChannelGrid channels={channels} watchTimeMap={watchTimeMap} />
      )}
    </main>
  );
}
