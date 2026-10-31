import { describe, expect, it } from 'vitest';
import { assertGalleryDealNotExpired } from './galleryDealOutcome';

describe('galeri teklifi sonucu', () => {
  it('gerçekten tamamlanan karşı teklifte pencerenin kapanmasına izin verir', () => {
    expect(() => assertGalleryDealNotExpired(null)).not.toThrow();
  });

  it('süresi dolan karşı teklifi başarı gibi göstermez', () => {
    expect(() => assertGalleryDealNotExpired('expired')).toThrow('Teklifin süresi doldu');
  });
});
