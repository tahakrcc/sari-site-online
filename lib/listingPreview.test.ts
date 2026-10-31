import { afterEach, expect, it, vi } from 'vitest';
import { getListingPreview, rememberListingPreview } from './listingPreview';

afterEach(() => vi.useRealTimers());
it('limits preview to the selected listing and account, and expires it', () => {
  vi.useFakeTimers();
  rememberListingPreview('alice', { id: 'one', title: 'Car', price: 100, photoUrls: ['a', 'b'], model3d: 'bmv-m4' });
  expect(getListingPreview('alice', 'one')?.photoUrls).toEqual(['a']);
  expect(getListingPreview('alice', 'one')?.model3d).toBe('bmv-m4');
  expect(getListingPreview('bob', 'one')).toBeUndefined();
  expect(getListingPreview('alice', 'two')).toBeUndefined();
  vi.advanceTimersByTime(60_000);
  expect(getListingPreview('alice', 'one')).toBeUndefined();
});
it('keeps only the last selection and copies photo references', () => {
  const photos = ['a'];
  rememberListingPreview('alice', { id: 'one', title: 'Car', price: 100, photoUrls: photos });
  photos[0] = 'changed';
  expect(getListingPreview('alice', 'one')?.photoUrls).toEqual(['a']);
  rememberListingPreview('alice', { id: 'two', title: 'Other', price: 200 });
  expect(getListingPreview('alice', 'one')).toBeUndefined();
});
