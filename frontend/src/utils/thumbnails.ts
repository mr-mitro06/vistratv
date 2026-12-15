import type { Channel } from '../types/tv';

export function getCategoryThumbnail(categoryIdOrName: string): string {
  const key = categoryIdOrName.toLowerCase();
  if (key.includes('sport') || key.includes('cricket') || key.includes('foot')) {
    return '/thumbnails/sports.jpg';
  }
  if (
    key.includes('news') ||
    key.includes('business') ||
    key.includes('weather') ||
    key.includes('legislative') ||
    key.includes('public')
  ) {
    return '/thumbnails/news.jpg';
  }
  if (key.includes('movie') || key.includes('cinema') || key.includes('classic')) {
    return '/thumbnails/movies.jpg';
  }
  if (key.includes('music') || key.includes('concert')) {
    return '/thumbnails/music.jpg';
  }
  if (key.includes('kid') || key.includes('anim') || key.includes('family')) {
    return '/thumbnails/kids.jpg';
  }
  if (
    key.includes('doc') ||
    key.includes('science') ||
    key.includes('edu') ||
    key.includes('nature') ||
    key.includes('travel')
  ) {
    return '/thumbnails/documentary.jpg';
  }
  if (
    key.includes('entertain') ||
    key.includes('comedy') ||
    key.includes('lifestyle') ||
    key.includes('cook')
  ) {
    return '/thumbnails/entertainment.jpg';
  }
  return '/thumbnails/general.jpg';
}

export function getChannelThumbnail(channel: Channel): string {
  const cat = (channel.category || channel.categories?.[0] || '').toLowerCase();
  if (cat && cat !== 'general' && cat !== 'undefined') {
    const match = getCategoryThumbnail(cat);
    if (match !== '/thumbnails/general.jpg') return match;
  }
  if (channel.isKerala || channel.language?.toLowerCase() === 'malayalam') {
    return '/thumbnails/kerala.jpg';
  }
  if (channel.countryCode === 'IN') {
    return '/thumbnails/india.jpg';
  }
  if (channel.countryCode && channel.countryCode !== 'INT') {
    return '/thumbnails/international.jpg';
  }
  return '/thumbnails/general.jpg';
}
