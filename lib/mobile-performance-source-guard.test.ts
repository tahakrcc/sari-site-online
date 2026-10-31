import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (file: string) => fs.readFileSync(file, 'utf8');

describe('mobile performance wiring', () => {
  it('removes home counts only, retaining listing filter counts', () => {
    expect(read('app/(tabs)/index.tsx')).not.toContain('useMarketCategorySummary');
    expect(read('app/(tabs)/index.tsx')).not.toContain('{item.count}');
    const listings = read('app/(tabs)/listings.tsx');
    expect(listings).toContain('count: isSearchActive || !facetCountsReady ? undefined : summaryCount(marketAggregations');
    expect(listings).toContain('if (filterOpen && marketAggregationFeed.canLoadMore)');
    expect(listings).not.toContain('marketAggregations.length < 200');
  });
  it('does not replace the full listings screen while fetching first page', () => {
    const source = read('app/(tabs)/listings.tsx');
    expect(source).not.toContain('if (isLoadingFirst) return');
    expect(source).toContain('<ListingSkeleton />');
    expect(source).toContain('isFocused && !isSearchActive');
    expect(source).toContain("usePromotedListingsState(secondaryFeedEnabled && !isSearchActive && sort === 'recommended')");
  });
  it('uses actual scene ready signals and disables shutter until ready', () => {
    const source = read('components/vehicle/PhotoStudioModal.tsx');
    expect(source.match(/onReady=\{/g)).toHaveLength(3);
    expect(source).toContain('disabled={!ready');
    expect(source).toContain('Tekrar dene');
    expect(read('components/3d/WebViewGalleryViewer.tsx')).toContain('carsLoaded === cars.length');
    expect(read('components/3d/WebViewVehicleStudio.tsx')).toContain("addEventListener('error'");
  });
  it('mounts studios only on demand and installs the error reporter once', () => {
    expect(read('app/(tabs)/create.tsx')).toContain('selectedVehicle && studioOpen');
    expect(read('app/(tabs)/create.tsx')).toContain("lazy(() => import('@/components/vehicle/PhotoStudioModal')");
    expect(read('app/_layout.tsx')).not.toContain('<OperationalReporter');
    expect(read('providers/ConvexClientProvider.tsx')).toContain('<OperationalReporter');
  });
});
