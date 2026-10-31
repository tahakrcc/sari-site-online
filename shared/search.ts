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

// Model kodları hem bitişik hem ayrık yazılabiliyor: MT-07/MT07, R25/R 25.
// İki biçimi de dizine eklemek aramayı sayfa taramasına veya marka adına bağımlı kılmaz.
export function buildSearchText(parts: Array<string | number | null | undefined>): string {
  const values = parts.filter((part) => part !== null && part !== undefined).map(String);
  const normalized = normalizeSearchText(values.join(' '));
  const aliases = new Set<string>();
  for (const value of values) {
    const part = normalizeSearchText(value);
    if (!/[a-z]/.test(part) || !/\d/.test(part)) continue;
    const compact = part.replaceAll(' ', '');
    if (compact.length <= 32) {
      aliases.add(compact);
      aliases.add(compact.replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g, '$& '));
    }
  }
  return [normalized, ...aliases].join(' ').trim();
}

export function matchesSmartSearch(parts: Array<string | number | null | undefined>, query: string): boolean {
  const terms = searchTerms(query);
  if (!terms.length) return true;
  const haystack = buildSearchText(parts);
  return terms.every((term) => haystack.includes(term));
}

export function buildListingSearchTokens(parts: Array<string | number | null | undefined>): string {
  const raw = parts.filter((part) => part !== null && part !== undefined && String(part).trim()).join(' ').trim();
  return `${raw.toLocaleLowerCase('tr-TR')} ${buildSearchText(parts)}`.trim().slice(0, 8_000);
}
