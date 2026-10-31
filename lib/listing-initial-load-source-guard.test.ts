import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(new URL('../app/(tabs)/listings.tsx', import.meta.url), 'utf8');
const card = readFileSync(new URL('../components/ui/ListingCard.tsx', import.meta.url), 'utf8');
const store = readFileSync(new URL('../store/listings.ts', import.meta.url), 'utf8');

describe('ilan ilk yükleme kaynak koruması', () => {
  it('detay açıkken normal, önerilen ve arama sayfalarının sorgularını korur', () => {
    expect(screen).toContain("isFocused || pathname.startsWith('/listing/')");
    expect(screen).toContain('keepListingFeed && !isSearchActive && !balancedFeed');
    expect(screen.match(/keepListingFeed && balancedFeed/g)).toHaveLength(2);
    expect(screen).toContain('useGlobalSearchListings(deferredQuery, keepListingFeed,');
  });

  it('ekran dışındaki kaydırma ve görünür satır olayları kayıtlı konumu ezmez', () => {
    expect(screen.match(/if \(!listFocusedRef.current \|\| restorePendingRef.current\) return;/g)).toHaveLength(2);
    expect(screen).toContain('if (!listFocusedRef.current || !resultsRef.current.length) return;');
  });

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
    expect(card).toContain('useIsFavoriteListing(listing.id, listing.isFavorite, isFocused)');
  });
});
