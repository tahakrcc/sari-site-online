import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { storeRatingUrl } from './storeLinks';
import config from '../app.json';

it('opens the iPhone review page without requiring native manifest metadata', () => {
  expect(storeRatingUrl('ios')).toBe('https://apps.apple.com/tr/app/id6804392168?action=write-review');
});
it('opens the Android listing for the installed package', () => {
  const url = new URL(storeRatingUrl('android'));
  expect(url.origin).toBe('https://play.google.com');
  expect(url.searchParams.get('id')).toBe(config.expo.android.package);
});
it('keeps both website download buttons aligned with app store configuration', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const links = [...html.matchAll(/<a\b[^>]*class="store"[^>]*>/g)].map(match => match[0]);
  expect(links).toHaveLength(4);
  for (const url of [config.expo.ios.appStoreUrl, config.expo.android.playStoreUrl]) {
    const buttons = links.filter(link => link.includes(url));
    expect(buttons).toHaveLength(2);
    expect(buttons.every(link => !link.includes('aria-disabled="true"'))).toBe(true);
  }
});
it('offers both downloads on the website for other platforms', () => {
  expect(storeRatingUrl('web')).toBe('https://sariaraba.com.tr/');
});
