import { expect, it } from 'vitest';
import { listingImageSize } from './listingImageSize';

it('never enlarges a small studio photo', () => expect(listingImageSize(800, 600)).toEqual({ width: 800, height: 600 }));
it('caps the longest edge in landscape and portrait', () => {
  expect(listingImageSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
  expect(listingImageSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
});
it('rejects invalid dimensions', () => expect(() => listingImageSize(0, 100)).toThrow());
