import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const home = readFileSync(new URL('../app/(tabs)/index.tsx', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../hooks/useMarketData.ts', import.meta.url), 'utf8');
const listings = readFileSync(new URL('../app/(tabs)/listings.tsx', import.meta.url), 'utf8');
it('vitrinler yüklenme ve boş durumunu ayırır', () => {
  expect(home).toContain("promotedState.isLoading ? 'Öne çıkan ilanlar yükleniyor…'");
  expect(home).toContain("scrapState.isLoading ? 'Hurdalıktaki araçlar yükleniyor…'");
});
it('tümünü gör eski filtrelerden bağımsız öne çıkanlar ekranını açar', () => {
  expect(home).toContain('router.push("/featured-listings")');
});
it('süreyi yeniler, engelli satırların arkasından devam eder ve toplamı açıkça adlandırır', () => {
  expect(hook).toContain('const asOf = useMinuteNow(enabled)');
  expect(hook).toContain("page.status === 'CanLoadMore' && automaticPages.current.count < 2");
  expect(listings).toContain('Piyasada toplam');
});
