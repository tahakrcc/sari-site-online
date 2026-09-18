const SEARCH_SEPARATOR = /[^a-z0-9]+/g;

export function normalizeSearchText(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .replaceAll('ç', 'c')
    .replaceAll('ğ', 'g')
    .replaceAll('ö', 'o')
    .replaceAll('ş', 's')
    .replaceAll('ü', 'u')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(SEARCH_SEPARATOR, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function searchTerms(value: string): string[] {
  return [...new Set(normalizeSearchText(value).split(' ').filter(Boolean))].slice(0, 10);
}

export function matchesSmartSearch(parts: Array<string | number | null | undefined>, query: string): boolean {
  const terms = searchTerms(query);
  if (!terms.length) return true;
  const haystack = normalizeSearchText(parts.filter((part) => part !== null && part !== undefined).join(' '));
  return terms.every((term) => haystack.includes(term));
}

export function buildListingSearchTokens(parts: Array<string | number | null | undefined>): string {
  const raw = parts.filter((part) => part !== null && part !== undefined && String(part).trim()).join(' ').trim();
  const normalized = normalizeSearchText(raw);
  return `${raw.toLocaleLowerCase('tr-TR')} ${normalized}`.trim().slice(0, 8_000);
}
