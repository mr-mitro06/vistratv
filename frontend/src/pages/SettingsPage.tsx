import {
  CheckCircle2,
  Database,
  Download,
  Droplets,
  Gauge,
  Heart,
  Info,
  Keyboard,
  Link2,
  Plus,
  RefreshCw,
  Sliders,
  Smartphone,
  Trash2,
  Volume2,
  Zap
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useCatalog } from '../hooks/useCatalog';
import { addCustomSource, deleteCustomSource, fetchCustomSources } from '../services/api';
import type { CustomApiSource, StreamMode, ThemeId } from '../types/tv';

const THEMES: Array<{ id: ThemeId; name: string; swatch: string; desc: string }> = [
  {
    id: 'obsidian',
    name: 'Obsidian Frosted Glass',
    swatch: 'linear-gradient(135deg, #2B323F 0%, #0D1016 100%)',
    desc: 'Balanced smoky graphite & silver glass'
  },
  {
    id: 'midnight',
    name: 'Titanium Silver Mist',
    swatch: 'linear-gradient(135deg, #64748B 0%, #242D3C 100%)',
    desc: 'Brighter macOS 26 luminous frosted glass'
  },
  {
    id: 'cinema',
    name: 'Carbon OLED Theater',
    swatch: 'linear-gradient(135deg, #16181D 0%, #020304 100%)',
    desc: 'Pitch-black ultra-contrast cinema dark'
  }
];

const STREAM_MODES: Array<{
  id: StreamMode;
  name: string;
  desc: string;
  icon: typeof Zap;
}> = [
  {
    id: 'booster',
    name: 'Network Booster',
    desc: 'Probes fastest edge stream, pre-connects origins & prefetches initial segments',
    icon: Zap
  },
  {
    id: 'balanced',
    name: 'Balanced Adaptive',
    desc: 'Standard adaptive HLS streaming without aggressive prefetching',
    icon: Gauge
  },
  {
    id: 'low_data',
    name: '2 Mbps Low Internet Mode',
    desc: 'Caps bitrate <=1.6 Mbps (<=480p) & stabilizes buffer so streams play smoothly on 2 Mbps',
    icon: Droplets
  }
];

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    health,
    triggerCatalogRefresh,
    clearAllServerCache,
    clearFavorites,
    clearHistory,
    favorites,
    history,
    isSyncing,
    canNativeInstall,
    isStandalone,
    setInstallModalOpen
  } = useApp();
  const { countries, categories } = useCatalog();
  const [notice, setNotice] = useState<string | null>(null);
  const [customSources, setCustomSources] = useState<CustomApiSource[]>([]);
  const [srcName, setSrcName] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcType, setSrcType] = useState<'m3u' | 'json'>('m3u');
  const [addingSource, setAddingSource] = useState(false);

  useEffect(() => {
    fetchCustomSources()
      .then((res) => setCustomSources(res.sources))
      .catch(() => undefined);
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleRefresh = async () => {
    try {
      await triggerCatalogRefresh();
      flashNotice('Channel directory refreshed successfully.');
    } catch {
      flashNotice('Unable to refresh upstream directory right now. Preserving cached data.');
    }
  };

  const handleClearCache = async () => {
    try {
      await clearAllServerCache();
      flashNotice('Local server & logo cache cleared and reloaded.');
    } catch {
      flashNotice('Cache cleared locally; unable to reach upstream for reload.');
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcUrl.trim()) return;
    setAddingSource(true);
    try {
      const res = await addCustomSource({
        name: srcName.trim() || 'Custom Playlist',
        url: srcUrl.trim(),
        type: srcType
      });
      setCustomSources(res.sources);
      setSrcName('');
      setSrcUrl('');
      await triggerCatalogRefresh();
      flashNotice(`Added "${res.source.name}" and merged channels.`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Failed to add custom source URL.');
    } finally {
      setAddingSource(false);
    }
  };

  const handleDeleteSource = async (id: string) => {
    try {
      const res = await deleteCustomSource(id);
      setCustomSources(res.sources);
      await triggerCatalogRefresh();
      flashNotice('Custom source removed.');
    } catch {
      flashNotice('Failed to remove source.');
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 md:px-6 pt-2 pb-24 md:pb-14 space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
          Settings
        </h1>
        <p className="text-xs md:text-sm text-white/55 mt-1">
          Configure Liquid Glass theme, 2 Mbps streaming, player auto-hide, and custom streaming APIs
        </p>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-2xl liquid-glass text-xs md:text-sm text-white flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Install App & Home Screen Shortcuts */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-white/80" />
            <div>
              <h2 className="font-display text-base md:text-lg font-bold text-white">
                Install VISTRA TV &amp; Home Screen Shortcuts
              </h2>
              <p className="text-xs text-white/60 mt-0.5">
                Install as a Chrome / Edge / Mobile PWA, or pin individual channels with their channel icon and name.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setInstallModalOpen(true)}
            className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              canNativeInstall && !isStandalone ? 'glass-pill-active' : 'glass-pill-idle'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {isStandalone
                ? 'Installed Standalone'
                : canNativeInstall
                  ? 'Install on Device'
                  : 'Install App Guide'}
            </span>
          </button>
        </div>
      </section>

      {/* Theme Selection */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-4">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">Appearance</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-tv-focusable="true"
                onClick={() => updateSettings({ theme: t.id })}
                className={`p-3.5 rounded-2xl text-left transition-all cursor-pointer ${
                  active ? 'glass-pill-active' : 'liquid-glass-card text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="w-7 h-7 rounded-lg border border-black/20 shadow-inner shrink-0"
                    style={{ background: t.swatch }}
                  />
                  <div>
                    <div className="text-sm font-semibold">
                      {t.name}
                    </div>
                    <div className={`text-xs ${active ? 'opacity-75' : 'text-white/60'}`}>
                      {t.desc}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Playback & Streaming Mode */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-5">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">
            Playback, Network Booster & 2 Mbps Mode
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {STREAM_MODES.map((m) => {
            const ModeIcon = m.icon;
            const active = settings.streamMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-tv-focusable="true"
                onClick={() => updateSettings({ streamMode: m.id })}
                className={`p-4 rounded-2xl text-left transition-all cursor-pointer ${
                  active ? 'glass-pill-active' : 'liquid-glass-card text-white'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ModeIcon className="w-4 h-4" />
                  <span>{m.name}</span>
                </div>
                <p className={`text-xs mt-1.5 leading-relaxed ${active ? 'opacity-75' : 'text-white/60'}`}>
                  {m.desc}
                </p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-white/60">Default Country Filter</span>
            <select
              value={settings.defaultCountry}
              onChange={(e) => updateSettings({ defaultCountry: e.target.value })}
              className="w-full h-10 px-3.5 rounded-xl bg-black/50 border border-white/[0.16] text-sm text-white focus:border-white focus:outline-none"
            >
              <option value="all" className="bg-[#0B0D12]">All Countries</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code} className="bg-[#0B0D12]">
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-white/60">Default Category Filter</span>
            <select
              value={settings.defaultCategory}
              onChange={(e) => updateSettings({ defaultCategory: e.target.value })}
              className="w-full h-10 px-3.5 rounded-xl bg-black/50 border border-white/[0.16] text-sm text-white focus:border-white focus:outline-none"
            >
              <option value="all" className="bg-[#0B0D12]">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name} className="bg-[#0B0D12]">
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-white/70">
            <span>Auto-Switch Source Wait Timeout</span>
            <span className="text-white">
              {settings.streamTimeoutSec >= 60
                ? `${settings.streamTimeoutSec / 60} min`
                : `${settings.streamTimeoutSec}s`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: '30 seconds', sec: 30 },
              { label: '1 minute', sec: 60 },
              { label: '90 seconds', sec: 90 },
              { label: '2 minutes', sec: 120 }
            ].map((opt) => (
              <button
                key={opt.sec}
                type="button"
                data-tv-focusable="true"
                onClick={() => updateSettings({ streamTimeoutSec: opt.sec })}
                className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  settings.streamTimeoutSec === opt.sec ? 'glass-pill-active' : 'glass-pill-idle'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-white font-medium">Default Volume</span>
            <span className="text-white/80 font-semibold">
              {Math.round(settings.defaultVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.defaultVolume}
            onChange={(e) => updateSettings({ defaultVolume: Number(e.target.value) })}
            className="glass-slider w-full cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {(
            [
              {
                key: 'autoplay',
                label: 'Autoplay on Channel Open',
                desc: 'Start live video automatically when selecting a channel'
              },
              {
                key: 'preferHd',
                label: 'Prefer Highest Quality (HLS ABR)',
                desc: 'Automatically select highest compatible stream variant'
              },
              {
                key: 'autoFallbackStream',
                label: 'Auto-Switch Unresponsive Source',
                desc: 'Automatically switch to next source if stream errors or hangs'
              },
              {
                key: 'boostFavorites',
                label: 'Boost Favourites to Top',
                desc: 'Pin your starred channels first in Live TV lists'
              },
              {
                key: 'autoHideHud',
                label: 'Auto-Hide Player Controls',
                desc: 'Automatically fade player UI during playback'
              }
            ] as const
          ).map((toggle) => {
            const enabled = settings[toggle.key];
            return (
              <button
                key={toggle.key}
                type="button"
                data-tv-focusable="true"
                onClick={() => updateSettings({ [toggle.key]: !enabled })}
                className="p-3.5 rounded-2xl liquid-glass-card flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{toggle.label}</div>
                  <div className="text-xs text-white/55 mt-0.5">{toggle.desc}</div>
                </div>
                <span
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    enabled ? 'bg-white' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full transition-transform ${
                      enabled ? 'translate-x-5 bg-[#0B0D12]' : 'translate-x-0 bg-white'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <div className="text-sm font-semibold text-white">Player Auto-Hide Delay</div>
            <div className="text-xs text-white/55">How quickly controls fade while playing</div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-full pill-capsule">
            {[
              { label: '1.5s', ms: 1500 },
              { label: '2.5s', ms: 2500 },
              { label: '4s', ms: 4000 }
            ].map((opt) => (
              <button
                key={opt.ms}
                type="button"
                data-tv-focusable="true"
                onClick={() => updateSettings({ autoHideHud: true, autoHideDelayMs: opt.ms })}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  settings.autoHideHud && settings.autoHideDelayMs === opt.ms
                    ? 'bg-white text-[#0B0D12]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Custom Streaming API / M3U Source Manager */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-4">
        <div className="flex items-center gap-2.5">
          <Link2 className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">
            Custom Streaming API / M3U Sources
          </h2>
        </div>
        <p className="text-xs text-white/60">
          Add any public M3U playlist or JSON channel API URL to merge and deduplicate additional live channels.
        </p>

        <form onSubmit={(e) => void handleAddSource(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={srcName}
            onChange={(e) => setSrcName(e.target.value)}
            placeholder="Source Name (e.g. Regional Feed)"
            className="md:col-span-3 h-10 px-3.5 rounded-xl bg-black/50 border border-white/[0.16] text-xs md:text-sm text-white placeholder-white/40 focus:border-white focus:outline-none"
          />
          <input
            type="url"
            required
            value={srcUrl}
            onChange={(e) => setSrcUrl(e.target.value)}
            placeholder="https://example.com/channels.m3u or .json"
            className="md:col-span-5 h-10 px-3.5 rounded-xl bg-black/50 border border-white/[0.16] text-xs md:text-sm text-white placeholder-white/40 focus:border-white focus:outline-none"
          />
          <select
            value={srcType}
            onChange={(e) => setSrcType(e.target.value as 'm3u' | 'json')}
            className="md:col-span-2 h-10 px-3 rounded-xl bg-black/50 border border-white/[0.16] text-xs md:text-sm text-white focus:border-white focus:outline-none"
          >
            <option value="m3u" className="bg-[#0B0D12]">M3U Playlist</option>
            <option value="json" className="bg-[#0B0D12]">JSON API</option>
          </select>
          <button
            type="submit"
            disabled={addingSource}
            className="md:col-span-2 h-10 rounded-xl bg-white text-[#0B0D12] font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {addingSource ? 'Adding…' : 'Add Source'}
          </button>
        </form>

        {customSources.length > 0 && (
          <div className="space-y-2 pt-1">
            {customSources.map((src) => (
              <div
                key={src.id}
                className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/[0.1] flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">
                    {src.name} ({src.type.toUpperCase()})
                  </div>
                  <div className="text-white/50 truncate">
                    {src.url} · {src.channelCount ?? 0} channels
                    {src.lastError ? ` · Error: ${src.lastError}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSource(src.id)}
                  aria-label={`Remove ${src.name}`}
                  className="p-2 rounded-full hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Channel Sync & Local Data Management */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-4">
        <div className="flex items-center gap-2.5">
          <Database className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">
            Channel Directory & Storage
          </h2>
        </div>

        <div className="p-4 rounded-2xl liquid-glass-card flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="space-y-1">
            <div className="text-white font-semibold">
              {health?.channelCount ? `${health.channelCount.toLocaleString()} Active Channels` : 'Catalog Pending'}
            </div>
            <div className="text-xs text-white/55">
              Last updated:{' '}
              {health?.updatedAt ? new Date(health.updatedAt).toLocaleString() : 'Never'}
              {health?.stale ? ' (Cached offline snapshot)' : ''}
            </div>
          </div>

          <button
            type="button"
            data-tv-focusable="true"
            disabled={isSyncing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#0B0D12] text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Refresh Channel Data
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => void handleClearCache()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass text-xs font-medium text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-white/70" />
            Clear Server & Logo Cache
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              clearFavorites();
              flashNotice('Saved favourites cleared.');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass text-xs font-medium text-white cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5 text-white/70" />
            Clear Favourites ({favorites.length})
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              clearHistory();
              flashNotice('Viewing history cleared.');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass text-xs font-medium text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-white/70" />
            Clear History ({history.length})
          </button>
        </div>
      </section>

      {/* Keyboard & TV Remote Shortcuts */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-4">
        <div className="flex items-center gap-2.5">
          <Keyboard className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">
            TV & Keyboard Controls
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {[
            ['Arrow Keys', 'Navigate cards & menus'],
            ['Enter', 'Watch channel / select'],
            ['/', 'Quick search'],
            ['Space', 'Play / Pause (Player)'],
            ['Arrow Up / Down', 'Volume Up / Down (Player)'],
            ['Arrow Left / Right', 'Previous / Next Channel (Player)'],
            ['F', 'Toggle Fullscreen (Player)'],
            ['G', 'Live Channel Guide (Player)'],
            ['H', 'Hide / Show Player UI'],
            ['M', 'Mute / Unmute (Player)'],
            ['Esc / Backspace', 'Go Back / Exit Player']
          ].map(([key, action]) => (
            <div
              key={key}
              className="px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-between gap-2"
            >
              <span className="text-white/65">{action}</span>
              <kbd className="px-2 py-0.5 rounded bg-white/[0.1] text-white font-mono font-semibold">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      {/* About */}
      <section className="p-5 md:p-6 rounded-2xl liquid-glass space-y-2">
        <div className="flex items-center gap-2.5">
          <Info className="w-4 h-4 text-white/80" />
          <h2 className="font-display text-base md:text-lg font-bold text-white">About VISTRA TV</h2>
        </div>
        <p className="text-xs md:text-sm text-white/60 leading-relaxed">
          VISTRA TV ({health?.version || '1.0.0'}) — <span className="text-white">Your World. Your Television.</span>{' '}
          Runs locally or self-hosted for Windows TV, laptops, and mobile devices. Public broadcast
          metadata and stream links are retrieved dynamically from the open-source{' '}
          <span className="text-white">iptv-org</span> directory referenced by FreeTV Garden,
          combined with <span className="text-white">AirwaveTV</span> public FAST &amp; Free-TV feeds
          plus any custom M3U/JSON API sources you add.
        </p>
      </section>
    </main>
  );
}
