import { AnimatePresence, motion } from 'framer-motion';
import {
  Baby,
  Clock,
  Compass,
  Download,
  Droplets,
  Gauge,
  Globe,
  Heart,
  Home,
  LayoutGrid,
  MapPin,
  Menu,
  Radio,
  Search,
  Settings,
  Smartphone,
  Sun,
  Trophy,
  WifiOff,
  X,
  Zap
} from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import type { NavPage, StreamMode } from '../types/tv';
import { CountryFlag } from './CountryFlag';
import { GlassDropdown } from './GlassDropdown';

const PRIMARY_TABS: Array<{ id: NavPage; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'live', label: 'Live TV', icon: Radio },
  { id: 'sports', label: 'Sports', icon: Trophy },
  { id: 'kids', label: 'Kids', icon: Baby }
];

interface NavbarProps {
  onOpenRemoteModal: () => void;
  onEnterPhoneRemote: () => void;
  remoteConnectedCount: number;
}

export function Navbar({
  onOpenRemoteModal,
  onEnterPhoneRemote,
  remoteConnectedCount
}: NavbarProps) {
  const {
    page,
    navigate,
    health,
    isOnline,
    favorites,
    settings,
    updateSettings,
    canNativeInstall,
    isStandalone,
    setInstallModalOpen
  } = useApp();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const setStreamMode = (streamMode: StreamMode) => {
    updateSettings({ streamMode });
  };

  const modeMeta =
    settings.streamMode === 'low_data'
      ? { shortLabel: '2 Mbps', icon: Droplets, active: true }
      : settings.streamMode === 'booster'
        ? { shortLabel: 'Booster', icon: Zap, active: false }
        : { shortLabel: 'Balanced', icon: Gauge, active: false };

  const ModeIcon = modeMeta.icon;

  return (
    <>
      {/* Top Header inside floating Liquid Glass Shell */}
      <header className="w-full px-4 md:px-6 py-3.5 flex items-center justify-between gap-2 relative z-30">
        {/* Left: Wordmark */}
        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => navigate('home')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer rounded-full px-1 py-0.5 active:scale-95 transition-transform"
          aria-label="VISTRA TV Home"
        >
          <img src={`${import.meta.env.BASE_URL}icons/vistra-icon.svg`} alt="VISTRA TV" className="w-7 h-7 rounded-lg" />
          <span className="font-display text-base md:text-lg font-semibold tracking-tight text-white">
            VISTRA TV
          </span>
        </button>

        {/* Center: Dark Monochrome Pill Capsule (Desktop / Laptop) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-0.5 pill-capsule rounded-full p-1"
        >
          {PRIMARY_TABS.map((tab) => {
            const active = page === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-tv-focusable="true"
                onClick={() => navigate(tab.id)}
              className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                active ? 'text-[#0B0D12]' : 'text-white/75 hover:text-white'
              }`}
              >
                {active && (
                  <motion.span
                    layoutId="vistra-nav-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                    className="absolute inset-0 rounded-full glass-pill-active"
                  />
                )}
                <span
                  className="relative z-10"
                  style={{ color: active ? 'var(--pill-active-text)' : undefined }}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}

          <GlassDropdown
            label="Browse"
            active={page === 'categories' || page === 'countries'}
            options={[
              {
                id: 'all-live',
                label: 'All Live Channels',
                meta: health?.channelCount ? health.channelCount.toLocaleString() : undefined,
                icon: <Radio className="w-3.5 h-3.5" />,
                onSelect: () => navigate('live', { country: 'all', category: 'all', kerala: false })
              },
              {
                id: 'india',
                label: 'India Television',
                icon: <CountryFlag code="IN" className="w-3.5 h-2.5" />,
                onSelect: () => navigate('live', { country: 'IN', kerala: false })
              },
              {
                id: 'malayalam',
                label: 'Kerala & Malayalam',
                icon: <MapPin className="w-3.5 h-3.5" />,
                onSelect: () =>
                  navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })
              },
              {
                id: 'surya',
                label: 'Surya & Sun Network',
                icon: <Sun className="w-3.5 h-3.5" />,
                onSelect: () =>
                  navigate('live', { country: 'IN', q: 'Sun TV Network', kerala: false })
              },
              {
                id: 'categories',
                label: 'All Categories',
                icon: <LayoutGrid className="w-3.5 h-3.5" />,
                active: page === 'categories',
                onSelect: () => navigate('categories')
              },
              {
                id: 'countries',
                label: 'All Countries',
                icon: <Globe className="w-3.5 h-3.5" />,
                active: page === 'countries',
                onSelect: () => navigate('countries')
              }
            ]}
          />

          <GlassDropdown
            label="Library"
            active={page === 'favorites' || page === 'recent'}
            options={[
              {
                id: 'favorites',
                label: 'Favourites',
                meta: favorites.length > 0 ? String(favorites.length) : undefined,
                icon: <Heart className="w-3.5 h-3.5" />,
                active: page === 'favorites',
                onSelect: () => navigate('favorites')
              },
              {
                id: 'recent',
                label: 'Recently Watched',
                icon: <Clock className="w-3.5 h-3.5" />,
                active: page === 'recent',
                onSelect: () => navigate('recent')
              }
            ]}
          />

          <div className="w-px h-4 bg-white/15 mx-1" />

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('search')}
            aria-label="Search channels"
            title="Search (/)"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              page === 'search' ? 'bg-white text-[#0B0D12]' : 'text-white/75 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </nav>

        {/* Right: TV Remote, 2 Mbps Network Mode, Settings */}
        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.1] border border-white/[0.2] text-[11px] font-medium text-white/80">
              <WifiOff className="w-3 h-3" />
              <span className="hidden sm:inline">Offline</span>
            </span>
          )}

          {/* TV Remote Pairing (Desktop/Laptop) or Switch to Remote (Mobile) */}
          {!isStandalone && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => setInstallModalOpen(true)}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all active:scale-95 cursor-pointer ${
                canNativeInstall ? 'glass-pill-active' : 'glass-pill-idle'
              }`}
              title="Install VISTRA TV app on this device"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Install App</span>
            </button>
          )}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onOpenRemoteModal}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-pill-idle text-xs font-medium transition-all active:scale-95 cursor-pointer"
            title="Pair a phone on the same Wi-Fi to control this TV screen"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>
              {remoteConnectedCount > 0 ? `Remote (${remoteConnectedCount})` : 'TV Remote'}
            </span>
          </button>

          <button
            type="button"
            onClick={onEnterPhoneRemote}
            aria-label="Open Phone TV Remote"
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass text-[11px] font-medium text-white active:scale-95"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Remote</span>
          </button>

          <GlassDropdown
            label={modeMeta.shortLabel}
            align="right"
            variant="standalone"
            menuWidthClass="w-60"
            icon={
              <span className="inline-flex items-center gap-1.5">
                {modeMeta.active && <span className="w-1.5 h-1.5 rounded-full bg-current opacity-90" />}
                <ModeIcon className="w-3.5 h-3.5" />
              </span>
            }
            options={[
              {
                id: 'booster',
                label: 'Network Booster',
                meta: 'Fastest edge',
                icon: <Zap className="w-3.5 h-3.5" />,
                active: settings.streamMode === 'booster',
                onSelect: () => setStreamMode('booster')
              },
              {
                id: 'low_data',
                label: '2 Mbps Low Internet',
                meta: 'Stable <=480p',
                icon: <Droplets className="w-3.5 h-3.5" />,
                active: settings.streamMode === 'low_data',
                onSelect: () => setStreamMode('low_data')
              },
              {
                id: 'balanced',
                label: 'Balanced Adaptive',
                meta: 'Standard',
                icon: <Gauge className="w-3.5 h-3.5" />,
                active: settings.streamMode === 'balanced',
                onSelect: () => setStreamMode('balanced')
              }
            ]}
          />

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('search')}
            aria-label="Search"
            className="md:hidden w-8 h-8 rounded-full liquid-glass flex items-center justify-center text-white"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => navigate('settings')}
            aria-label="Settings"
            className={`hidden md:flex w-8 h-8 rounded-full items-center justify-center transition-colors cursor-pointer ${
              page === 'settings'
                ? 'glass-pill-active'
                : 'glass-pill-idle'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Mobile Floating Monochrome Bottom Pill Dock */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-3 inset-x-3 z-40 pill-capsule rounded-full px-2 py-1.5 flex items-center justify-around"
      >
        {PRIMARY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = page === tab.id && !mobileMoreOpen;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                navigate(tab.id);
              }}
              className={`flex-1 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                active ? 'glass-pill-active border-transparent' : 'text-white/65 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium leading-none">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className={`flex-1 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
            mobileMoreOpen || ['categories', 'countries', 'favorites', 'recent', 'settings'].includes(page)
              ? 'glass-pill-active border-transparent'
              : 'text-white/65 hover:text-white'
          }`}
        >
          {mobileMoreOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span className="text-[10px] font-medium leading-none">More</span>
        </button>
      </nav>

      {/* Mobile Glass Drawer */}
      <AnimatePresence>
        {mobileMoreOpen && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="md:hidden fixed bottom-20 inset-x-3 z-40 rounded-2xl liquid-glass-elevated p-3 grid grid-cols-2 gap-2"
          >
            {[
              {
                id: 'india',
                label: 'India TV',
                icon: <CountryFlag code="IN" className="w-3.5 h-2.5" />,
                fn: () => navigate('live', { country: 'IN', kerala: false })
              },
              {
                id: 'malayalam',
                label: 'Malayalam',
                icon: <MapPin className="w-3.5 h-3.5" />,
                fn: () => navigate('live', { country: 'IN', kerala: true, language: 'Malayalam' })
              },
              {
                id: 'surya',
                label: 'Surya & Sun',
                icon: <Sun className="w-3.5 h-3.5" />,
                fn: () => navigate('live', { country: 'IN', q: 'Sun TV Network', kerala: false })
              },
              {
                id: 'remote',
                label: 'Phone Remote',
                icon: <Smartphone className="w-3.5 h-3.5" />,
                fn: onEnterPhoneRemote
              },
              {
                id: 'install',
                label: isStandalone ? 'App Installed' : 'Install App',
                icon: <Download className="w-3.5 h-3.5" />,
                fn: () => setInstallModalOpen(true)
              },
              {
                id: 'categories',
                label: 'Categories',
                icon: <LayoutGrid className="w-3.5 h-3.5" />,
                fn: () => navigate('categories')
              },
              {
                id: 'countries',
                label: 'Countries',
                icon: <Compass className="w-3.5 h-3.5" />,
                fn: () => navigate('countries')
              },
              {
                id: 'favorites',
                label: `Favourites (${favorites.length})`,
                icon: <Heart className="w-3.5 h-3.5" />,
                fn: () => navigate('favorites')
              },
              {
                id: 'recent',
                label: 'Recent',
                icon: <Clock className="w-3.5 h-3.5" />,
                fn: () => navigate('recent')
              },
              {
                id: 'settings',
                label: 'Settings',
                icon: <Settings className="w-3.5 h-3.5" />,
                fn: () => navigate('settings')
              }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  item.fn();
                }}
                className="px-3 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] flex items-center gap-2 text-left text-xs font-medium text-white active:scale-95 transition-all"
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
