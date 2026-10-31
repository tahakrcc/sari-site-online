import { describe, expect, it } from 'vitest';

import { buildListingSearchTokens, buildSearchText, matchesSmartSearch, normalizeSearchText, searchTerms } from './search';

describe('smart search', () => {
  it('matches Turkish text when accents are omitted', () => {
    expect(normalizeSearchText('İstanbul, Çankaya · Şahin')).toBe('istanbul cankaya sahin');
    expect(matchesSmartSearch(['İstanbul, Çankaya', 'Tofaş Şahin'], 'istanbul sahin')).toBe(true);
  });

  it('matches every word regardless of order and punctuation', () => {
    expect(matchesSmartSearch(['BMW', '320i', 'Otomatik', 2020], '2020 bmw otomatik')).toBe(true);
    expect(searchTerms('@galeri-bmw bmw')).toEqual(['galeri', 'bmw']);
  });

  it('stores raw and normalized listing terms', () => {
    const tokens = buildListingSearchTokens(['Sarı Otomotiv', 'İzmir', 'Otomatik']);
    expect(tokens).toContain('sarı otomotiv');
    expect(tokens).toContain('sari otomotiv izmir otomatik');
  });

  it('finds model codes without a brand and with or without separators', () => {
    expect(matchesSmartSearch(['Yamaho', 'R25', 'Standart'], 'r25')).toBe(true);
    expect(matchesSmartSearch(['Yamaho', 'R25', 'Standart'], 'R 25')).toBe(true);
    expect(matchesSmartSearch(['Yamaho', 'MT-07', 'ABS'], 'mt07')).toBe(true);
    expect(matchesSmartSearch(['BMV', '3.20i', 'M Sport'], '320i')).toBe(true);
    expect(matchesSmartSearch(['Yamaho', 'R25'], 'r26')).toBe(false);
    expect(buildSearchText(['Yamaho', 'MT-07'])).toContain('mt07');
  });
});
