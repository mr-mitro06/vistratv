import { Heart, Trash2 } from 'lucide-react';
import { ErrorState } from '../components/ErrorState';
import { VirtualizedChannelGrid } from '../components/VirtualizedChannelGrid';
import { useApp } from '../context/AppContext';

export function FavoritesPage() {
  const { favorites, clearFavorites, navigate } = useApp();

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Heart className="w-6 h-6 text-white fill-current" />
            Favourites
          </h1>
          <p className="text-xs md:text-sm text-white/55 mt-1">
            {favorites.length} saved channel{favorites.length === 1 ? '' : 's'} · Boosted first in Live TV
          </p>
        </div>

        {favorites.length > 0 && (
          <button
            type="button"
            data-tv-focusable="true"
            onClick={clearFavorites}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-xs font-semibold text-[#A6ADBB] hover:text-rose-200 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear Favourites
          </button>
        )}
      </div>

      {favorites.length === 0 ? (
        <ErrorState
          kind="empty"
          title="No Favourite Channels Yet"
          message="Star any live television channel from Home, Live TV, or the video player to keep it saved here across restarts."
          onRetry={() => navigate('live')}
          retryLabel="Explore Live TV"
        />
      ) : (
        <VirtualizedChannelGrid channels={favorites} />
      )}
    </main>
  );
}
