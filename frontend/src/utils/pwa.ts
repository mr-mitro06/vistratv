import type { Channel } from '../types/tv';

const DEFAULT_TITLE = 'VISTRA TV — Your World. Your Television.';

export function getChannelShortcutPath(channelId: string): string {
  return `/channel/${encodeURIComponent(channelId)}`;
}

export function getChannelSquareIconUrl(channelId: string, size: 180 | 192 | 512 = 192): string {
  return `/api/channels/${encodeURIComponent(channelId)}/icon.png?size=${size}`;
}

export function getChannelManifestUrl(channelId: string): string {
  return `/api/channels/${encodeURIComponent(channelId)}/manifest.webmanifest`;
}

function setHeadTagAttr(selector: string, attr: string, value: string): void {
  const el = document.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function applyChannelManifestMetadata(channel: Pick<Channel, 'id' | 'name'>): void {
  if (typeof document === 'undefined') return;
  document.title = `${channel.name} — VISTRA TV`;
  setHeadTagAttr('link[rel="manifest"]', 'href', getChannelManifestUrl(channel.id));
  setHeadTagAttr('link[rel="apple-touch-icon"]', 'href', getChannelSquareIconUrl(channel.id, 180));
  setHeadTagAttr('link[rel="icon"][sizes="192x192"]', 'href', getChannelSquareIconUrl(channel.id, 192));
  setHeadTagAttr('meta[name="apple-mobile-web-app-title"]', 'content', channel.name);
}

export function restoreDefaultManifestMetadata(): void {
  if (typeof document === 'undefined') return;
  document.title = DEFAULT_TITLE;
  setHeadTagAttr('link[rel="manifest"]', 'href', '/manifest.webmanifest');
  setHeadTagAttr('link[rel="apple-touch-icon"]', 'href', '/icons/apple-touch-icon.png');
  setHeadTagAttr('link[rel="icon"][sizes="192x192"]', 'href', '/icons/icon-192.png');
  setHeadTagAttr('meta[name="apple-mobile-web-app-title"]', 'content', 'VISTRA TV');
}

export function extractDeepLinkChannelId(): string | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname;
  if (path.startsWith('/channel/') && path.length > '/channel/'.length) {
    try {
      return decodeURIComponent(path.slice('/channel/'.length).replace(/\/+$/, ''));
    } catch {
      return path.slice('/channel/'.length);
    }
  }
  const param = new URLSearchParams(window.location.search).get('channel');
  return param?.trim() ? param.trim() : null;
}
