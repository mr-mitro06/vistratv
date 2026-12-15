import { isStaticHostMode } from '../services/api';
import type { Channel } from '../types/tv';

const DEFAULT_TITLE = 'VISTRA TV — Your World. Your Television.';
let activeBlobManifestUrl: string | null = null;

export function getAppBase(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function stripAppBase(pathname: string): string {
  const base = getAppBase();
  const baseNoTrail = base.slice(0, -1);
  if (baseNoTrail && pathname === baseNoTrail) return '/';
  if (base !== '/' && pathname.startsWith(base)) {
    return `/${pathname.slice(base.length).replace(/^\/+/, '')}`;
  }
  return pathname || '/';
}

export function getChannelShortcutPath(channelId: string): string {
  if (isStaticHostMode()) {
    return `${getAppBase()}?channel=${encodeURIComponent(channelId)}`;
  }
  return `${getAppBase()}channel/${encodeURIComponent(channelId)}`;
}

export function getChannelSquareIconUrl(
  channel: Pick<Channel, 'id' | 'logo'>,
  size: 180 | 192 | 512 = 192
): string {
  if (isStaticHostMode()) {
    return channel.logo || `${getAppBase()}icons/icon-${size === 180 ? 'apple-touch-icon' : size}.png`.replace('icon-apple-touch-icon.png', 'apple-touch-icon.png');
  }
  return `/api/channels/${encodeURIComponent(channel.id)}/icon.png?size=${size}`;
}

export function getChannelManifestUrl(channelId: string): string {
  return `/api/channels/${encodeURIComponent(channelId)}/manifest.webmanifest`;
}

function setHeadTagAttr(selector: string, attr: string, value: string): void {
  const el = document.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function applyChannelManifestMetadata(channel: Pick<Channel, 'id' | 'name' | 'logo'>): void {
  if (typeof document === 'undefined') return;
  document.title = `${channel.name} — VISTRA TV`;

  const appleIcon = getChannelSquareIconUrl(channel, 180);
  const icon192 = getChannelSquareIconUrl(channel, 192);
  setHeadTagAttr('link[rel="apple-touch-icon"]', 'href', appleIcon);
  setHeadTagAttr('link[rel="icon"][sizes="192x192"]', 'href', icon192);
  setHeadTagAttr('meta[name="apple-mobile-web-app-title"]', 'content', channel.name);

  if (isStaticHostMode()) {
    if (activeBlobManifestUrl) {
      URL.revokeObjectURL(activeBlobManifestUrl);
      activeBlobManifestUrl = null;
    }
    const baseAbs = new URL(getAppBase(), window.location.origin).toString();
    const startAbs = new URL(getChannelShortcutPath(channel.id), window.location.origin).toString();
    const fallback192 = new URL('icons/icon-192.png', baseAbs).toString();
    const fallback512 = new URL('icons/icon-512.png', baseAbs).toString();
    const channelPng =
      channel.logo && /\.png(\?|$)/i.test(channel.logo) ? channel.logo : null;
    const manifestObj = {
      id: startAbs,
      name: channel.name,
      short_name: channel.name.length <= 24 ? channel.name : channel.name.slice(0, 23).trim(),
      description: `Watch ${channel.name} live on VISTRA TV`,
      start_url: startAbs,
      scope: baseAbs,
      display: 'standalone',
      background_color: '#0d1016',
      theme_color: '#0d1016',
      icons: channelPng
        ? [
            { src: channelPng, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: fallback512, sizes: '512x512', type: 'image/png', purpose: 'any' }
          ]
        : [
            { src: fallback192, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: fallback512, sizes: '512x512', type: 'image/png', purpose: 'any' }
          ]
    };
    activeBlobManifestUrl = URL.createObjectURL(
      new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' })
    );
    setHeadTagAttr('link[rel="manifest"]', 'href', activeBlobManifestUrl);
  } else {
    setHeadTagAttr('link[rel="manifest"]', 'href', getChannelManifestUrl(channel.id));
  }
}

export function restoreDefaultManifestMetadata(): void {
  if (typeof document === 'undefined') return;
  if (activeBlobManifestUrl) {
    URL.revokeObjectURL(activeBlobManifestUrl);
    activeBlobManifestUrl = null;
  }
  const base = getAppBase();
  document.title = DEFAULT_TITLE;
  setHeadTagAttr('link[rel="manifest"]', 'href', `${base}manifest.webmanifest`);
  setHeadTagAttr('link[rel="apple-touch-icon"]', 'href', `${base}icons/apple-touch-icon.png`);
  setHeadTagAttr('link[rel="icon"][sizes="192x192"]', 'href', `${base}icons/icon-192.png`);
  setHeadTagAttr('meta[name="apple-mobile-web-app-title"]', 'content', 'VISTRA TV');
}
