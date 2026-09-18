import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = readFileSync(new URL('../app/promote-listing.tsx', import.meta.url), 'utf8');

describe('ilana özel öne çıkarma akışı', () => {
  test('ilanı yeniden seçtirmez ve iki öne çıkarma yöntemini gösterir', () => {
    expect(source).not.toContain('useMyListingsPaged');
    expect(source).not.toContain('AKTİF İLANLARIM');
    expect(source).toContain('listingId');
    expect(source).toContain('Reklam İzle');
    expect(source).toContain('Jeton Kullan');
  });
});
