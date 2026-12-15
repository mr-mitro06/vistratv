import type { Channel } from '../types/tv';

function thumbUrl(name: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}thumbnails/${name}`;
}

export function getCategoryThumbnail(categoryIdOrName: string): string {
  const key = categoryIdOrName.toLowerCase();
  if (key.includes('sport') || key.includes('cricket') || key.includes('foot')) {
    return thumbUrl('sports.jpg');
  }
  if (
    key.includes('news') ||
    key.includes('business') ||
    key.includes('weather') ||
    key.includes('legislative') ||
    key.includes('public')
  ) {
    return thumbUrl('news.jpg');
  }
  if (key.includes('movie') || key.includes('cinema') || key.includes('classic')) {
    return thumbUrl('movies.jpg');
  }
  if (key.includes('music') || key.includes('concert')) {
    return thumbUrl('music.jpg');
  }
  if (key.includes('kid') || key.includes('anim') || key.includes('family')) {
    return thumbUrl('kids.jpg');
  }
  if (
    key.includes('doc') ||
    key.includes('science') ||
    key.includes('edu') ||
    key.includes('nature') ||
    key.includes('travel')
  ) {
    return thumbUrl('documentary.jpg');
  }
  if (
    key.includes('entertain') ||
    key.includes('comedy') ||
    key.includes('lifestyle') ||
    key.includes('cook')
  ) {
    return thumbUrl('entertainment.jpg');
  }
  return thumbUrl('general.jpg');
}

export function getChannelThumbnail(channel: Channel): string {
  const cat = (channel.category || channel.categories?.[0] || '').toLowerCase();
  if (cat && cat !== 'general' && cat !== 'undefined') {
    const match = getCategoryThumbnail(cat);
    if (!match.endsWith('/general.jpg')) return match;
  }
  if (channel.isKerala || channel.language?.toLowerCase() === 'malayalam') {
    return thumbUrl('kerala.jpg');
  }
  if (channel.countryCode === 'IN') {
    return thumbUrl('india.jpg');
  }
  if (channel.countryCode && channel.countryCode !== 'INT') {
    return thumbUrl('international.jpg');
  }
  return thumbUrl('general.jpg');
}
