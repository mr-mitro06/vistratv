import type { Channel } from '../types/tv';

export function matchesChannelQuery(ch: Channel, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return true;

  const isSunDirectAlias = q.includes('sun direct') || q.includes('sundirect');
  return (
    ch.name.toLowerCase().includes(q) ||
    Boolean(ch.nativeName && ch.nativeName.toLowerCase().includes(q)) ||
    Boolean(ch.altNames && ch.altNames.some((a) => a.toLowerCase().includes(q))) ||
    Boolean(ch.owners && ch.owners.some((o) => o.toLowerCase().includes(q))) ||
    Boolean(isSunDirectAlias && ch.owners?.some((o) => o.toLowerCase().includes('sun tv'))) ||
    ch.country.toLowerCase().includes(q) ||
    ch.category.toLowerCase().includes(q) ||
    ch.categories.some((c) => c.toLowerCase().includes(q)) ||
    ch.language.toLowerCase().includes(q) ||
    ch.languages.some((l) => l.toLowerCase().includes(q)) ||
    Boolean(ch.network && ch.network.toLowerCase().includes(q))
  );
}
