import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(new URL('../app/(tabs)/listings.tsx', import.meta.url), 'utf8');
const card = readFileSync(new URL('../components/ui/ListingCard.tsx', import.meta.url), 'utf8');
const store = readFileSync(new URL('../store/listings.ts', import.meta.url), 'utf8');

describe('ilan ilk yükleme kaynak koruması', () => {
  it('yardımcı akışları tam ekran yükleme kapısına bağlamaz', () => {
    const gate = screen.match(/const isLoadingFirst =[\s\S]*?;\n/)?.[0] ?? '';
    expect(gate).toContain('listingFeed.isLoadingFirst');
    expect(gate).not.toContain('recommendedFeed.isLoading');
    expect(gate).not.toContain('promotedFeed.isLoading');
  });

  it('ilk sayfayı 12 kayıtla sınırlar ve sonradan eklenen satırlarda görünür konumu korur', () => {
    expect(store).toContain('const PAGE_SIZE = 12;');
    expect(screen).toContain('maintainVisibleContentPosition={{ minIndexForVisible: 0 }}');
  });

  it('kart sunucudan gelen toplu favori durumunu kullanır', () => {
    expect(card).toContain('useIsFavoriteListing(listing.id, listing.isFavorite)');
  });
});
