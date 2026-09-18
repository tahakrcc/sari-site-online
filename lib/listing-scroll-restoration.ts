export const LISTING_SCROLL_TOP_THRESHOLD = 640;

export type ListingScrollSnapshot = {
  scrollOffset: number;
  anchorListingId?: string;
  anchorIndex?: number;
};

export type ListingScrollTarget =
  | { kind: 'offset'; offset: number }
  | { kind: 'index'; index: number };

export function shouldShowListingScrollTop(scrollOffset: number): boolean {
  return scrollOffset >= LISTING_SCROLL_TOP_THRESHOLD;
}

export function resolveListingScrollTarget(
  listingIds: string[],
  snapshot: ListingScrollSnapshot,
): ListingScrollTarget {
  const offset = Math.max(0, snapshot.scrollOffset);
  if (!snapshot.anchorListingId || snapshot.anchorIndex === undefined) {
    return { kind: 'offset', offset };
  }

  const currentAnchorIndex = listingIds.indexOf(snapshot.anchorListingId);
  if (currentAnchorIndex >= 0 && currentAnchorIndex !== snapshot.anchorIndex) {
    return { kind: 'index', index: currentAnchorIndex };
  }

  return { kind: 'offset', offset };
}
