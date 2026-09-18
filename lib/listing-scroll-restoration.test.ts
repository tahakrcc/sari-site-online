import { describe, expect, it } from 'vitest';

import {
  LISTING_SCROLL_TOP_THRESHOLD,
  resolveListingScrollTarget,
  shouldShowListingScrollTop,
} from './listing-scroll-restoration';

describe('ilan listesi konum geri yükleme kuralları', () => {
  it('sıra değişmediyse tam piksel konumunu korur', () => {
    expect(resolveListingScrollTarget(['a', 'b', 'c'], {
      scrollOffset: 725,
      anchorListingId: 'b',
      anchorIndex: 1,
    })).toEqual({ kind: 'offset', offset: 725 });
  });

  it('canlı liste sırası değiştiyse aynı ilanı çapa olarak kullanır', () => {
    expect(resolveListingScrollTarget(['c', 'a', 'b'], {
      scrollOffset: 725,
      anchorListingId: 'b',
      anchorIndex: 1,
    })).toEqual({ kind: 'index', index: 2 });
  });

  it('çapa kapanmışsa güvenli piksel konumuna döner', () => {
    expect(resolveListingScrollTarget(['a', 'c'], {
      scrollOffset: 725,
      anchorListingId: 'b',
      anchorIndex: 1,
    })).toEqual({ kind: 'offset', offset: 725 });
  });

  it('en üste çık düğmesini eşikten sonra gösterir', () => {
    expect(shouldShowListingScrollTop(LISTING_SCROLL_TOP_THRESHOLD - 1)).toBe(false);
    expect(shouldShowListingScrollTop(LISTING_SCROLL_TOP_THRESHOLD)).toBe(true);
  });
});
