import { describe, expect, it } from 'vitest';

import { listingPhotoOrder, listingPhotoSequenceFromKey } from './listingPhotoOrder';

describe('listing photo order', () => {
  it('uses every catalog photo as a cover before repeating one', () => {
    const photos = ['front', 'rear', 'left', 'right'];
    const covers = Array.from({ length: photos.length }, (_, index) => listingPhotoOrder(photos, index)[0]);
    expect(new Set(covers)).toEqual(new Set(photos));
  });

  it('keeps the complete photo set without mutating the catalog order', () => {
    const photos = ['front', 'rear', 'left', 'right'];
    const ordered = listingPhotoOrder(photos, 5);
    expect(ordered).not.toEqual(photos);
    expect([...ordered].sort()).toEqual([...photos].sort());
    expect(photos).toEqual(['front', 'rear', 'left', 'right']);
  });

  it('changes the gallery order on later cover cycles', () => {
    const photos = ['front', 'rear', 'left', 'right'];
    expect(listingPhotoOrder(photos, 0)).not.toEqual(listingPhotoOrder(photos, photos.length));
  });

  it('creates a stable sequence from a listing key', () => {
    expect(listingPhotoSequenceFromKey('SSO-AAAA-1111')).toBe(listingPhotoSequenceFromKey('SSO-AAAA-1111'));
    expect(listingPhotoSequenceFromKey('SSO-AAAA-1111')).not.toBe(listingPhotoSequenceFromKey('SSO-BBBB-2222'));
  });
});
