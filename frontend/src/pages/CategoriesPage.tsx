import {
  Baby,
  BookOpen,
  Briefcase,
  Film,
  Flame,
  Gamepad2,
  Globe,
  HeartHandshake,
  Landmark,
  MapPin,
  Music,
  Newspaper,
  Sparkles,
  Trophy,
  Tv
} from 'lucide-react';
import { CountryFlag } from '../components/CountryFlag';
import { ErrorState } from '../components/ErrorState';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';
import { getCategoryThumbnail } from '../utils/thumbnails';

function getCategoryIcon(id: string) {
  switch (id.toLowerCase()) {
    case 'news':
      return Newspaper;
    case 'sports':
      return Trophy;
    case 'music':
      return Music;
    case 'movies':
      return Film;
    case 'kids':
    case 'animation':
      return Baby;
    case 'education':
    case 'educational':
    case 'science':
      return BookOpen;
    case 'documentary':
      return Globe;
    case 'religious':
      return HeartHandshake;
    case 'business':
      return Briefcase;
    case 'legislative':
    case 'public':
      return Landmark;
    case 'entertainment':
      return Sparkles;
    case 'comedy':
      return Flame;
    case 'interactive':
      return Gamepad2;
    default:
      return Tv;
  }
}

export function CategoriesPage() {
  const { navigate } = useApp();
  const { categories, loading, error, reload } = useCatalog();

  if (loading && categories.length === 0) {
    return (
      <div className="max-w-[1680px] mx-auto px-3 md:px-6 lg:px-10 pt-20 pb-24 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 animate-pulse">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl bg-white/[0.04]" />
        ))}
      </div>
    );
  }

  if (error && categories.length === 0) {
    return (
      <div className="px-4 pt-24 pb-24">
        <ErrorState
          kind={error.kind}
          title="Categories Unavailable"
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  return (
    <main className="px-4 md:px-6 pt-2 pb-24 md:pb-12 space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
          Browse Categories
        </h1>
        <p className="text-xs md:text-sm text-white/55 mt-1">
          {categories.length} live television categories generated from active broadcasts
        </p>
      </div>

      {/* Prominent Regional Focus: India & Malayalam */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => navigate('live', { country: 'IN' })}
          className="group relative overflow-hidden text-left p-5 rounded-2xl liquid-glass-card cursor-pointer flex items-center justify-between gap-4 min-h-[120px]"
        >
          <img
            src={`${import.meta.env.BASE_URL}thumbnails/india.jpg`}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover grayscale-[35%] brightness-[0.5] group-hover:scale-105 group-hover:brightness-[0.65] transition-all duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090B10]/90 via-[#090B10]/65 to-transparent" />
          <div className="relative z-10">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
              <CountryFlag code="IN" className="w-3.5 h-2.5" />
              Featured Region
            </span>
            <h2 className="font-display text-xl font-bold text-white mt-1">Indian Television</h2>
            <p className="text-xs text-white/70 mt-1">
              All active national & regional live channels across India
            </p>
          </div>
          <Tv className="relative z-10 w-6 h-6 text-white/75 shrink-0" />
        </button>

        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })}
          className="group relative overflow-hidden text-left p-5 rounded-2xl liquid-glass-card cursor-pointer flex items-center justify-between gap-4 min-h-[120px]"
        >
          <img
            src={`${import.meta.env.BASE_URL}thumbnails/kerala.jpg`}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover grayscale-[35%] brightness-[0.5] group-hover:scale-105 group-hover:brightness-[0.65] transition-all duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090B10]/90 via-[#090B10]/65 to-transparent" />
          <div className="relative z-10">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              Regional Spotlight
            </span>
            <h2 className="font-display text-xl font-bold text-white mt-1">Malayalam & Kerala TV</h2>
            <p className="text-xs text-white/70 mt-1">
              Dedicated Malayalam news, entertainment, movies & cultural streams
            </p>
          </div>
          <MapPin className="relative z-10 w-6 h-6 text-white/75 shrink-0" />
        </button>
      </div>

      {/* Dynamic Categories Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {categories.map((cat) => {
          const Icon = getCategoryIcon(cat.id);
          const thumbUrl = getCategoryThumbnail(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => navigate('live', { category: cat.name })}
              className="group relative overflow-hidden text-left p-4 rounded-2xl liquid-glass-card cursor-pointer flex flex-col justify-between min-h-[144px]"
            >
              <img
                src={thumbUrl}
                alt=""
                aria-hidden="true"
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover grayscale-[40%] brightness-[0.42] group-hover:brightness-[0.58] group-hover:scale-105 transition-all duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090B10]/92 via-[#090B10]/50 to-black/25" />

              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/[0.14] backdrop-blur-md border border-white/[0.2] flex items-center justify-center text-white group-hover:glass-pill-active transition-all">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.15] text-[11px] font-semibold text-white/85">
                  {cat.count.toLocaleString()}
                </span>
              </div>
              <div className="relative z-10 mt-3">
                <h3 className="font-display text-base font-bold text-white">
                  {cat.name}
                </h3>
                {cat.description && (
                  <p className="text-[11px] text-white/65 line-clamp-2 mt-0.5">{cat.description}</p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </main>
  );
}
