import { describe, expect, test } from 'vitest';

import {
  sanitizeAlertMessage,
  sanitizeAlertTitle,
  userFacingErrorMessage,
} from './errorPresentation';

describe('user-facing error presentation', () => {
  test('explains brokerage balance failures without exposing the code', () => {
    for (const raw of ['BROKERAGE_INSUFFICIENT_BALANCE', '[CONVEX M(brokerage:offer)] Server Error\nUncaught Error: BROKERAGE_INSUFFICIENT_BALANCE']) {
      expect(userFacingErrorMessage(raw)).toContain('Bakiyen');
      expect(sanitizeAlertMessage(raw)).not.toContain('BROKERAGE_');
    }
  });
  test('explains brokerage cooldown without exposing the code', () => {
    const raw = '[CONVEX M(brokerageSales:start)] Server Error\nUncaught Error: BROKERAGE_COOLDOWN';
    expect(userFacingErrorMessage(raw)).toBe('Yeni alıcı aramadan önce kısa bir süre bekle.');
    expect(sanitizeAlertMessage(raw)).not.toContain('BROKERAGE_');
  });
  test('turns the production listing upload error into helpful Turkish copy', () => {
    const raw = '[CONVEX M(listings:generateUploadUrl)] [Request ID: bac1156725db2b1b] Server Error\nUncaught Error: Günlük fotoğraf yükleme sınırına ulaşıldı. Daha sonra tekrar deneyin.\n at handler (../convex/listings.ts:123:4)\nCalled by client';

    const message = userFacingErrorMessage(raw);

    expect(message).toBe('Son 24 saatteki fotoğraf yükleme sınırına ulaştın. Bir süre bekleyip ilanını yeniden yayınlamayı dene.');
    expect(message).not.toMatch(/CONVEX|Request ID|Server Error|Called by client/iu);
  });

  test('keeps safe business explanations and hides implementation failures', () => {
    expect(userFacingErrorMessage(new Error('Teklifin 24 saatlik süresi doldu.')))
      .toBe('Teklifin 24 saatlik süresi doldu.');
    expect(userFacingErrorMessage(new Error('TypeError: Cannot read properties of undefined')))
      .toBe('İşlem şu anda tamamlanamadı. Lütfen tekrar dene.');
    expect(userFacingErrorMessage(new Error('NativeModule StoreKit disconnected'), 'Mağaza açılamadı.'))
      .toBe('Satın alma tamamlanamadı. Lütfen biraz sonra yeniden dene.');
  });

  test('reads safe ConvexError data and maps common situations', () => {
    expect(userFacingErrorMessage({ data: 'Bakiyen yetersiz.', message: 'Server Error' }))
      .toBe('Bakiyen bu işlem için yeterli değil.');
    expect(userFacingErrorMessage(new Error('Failed to fetch')))
      .toBe('Bağlantı kurulamadı. İnternet bağlantını kontrol edip yeniden dene.');
  });

  test('explains a full gallery inventory instead of showing a temporary purchase error', () => {
    const raw = '[CONVEX M(purchases:purchaseListing)] Server Error\nUncaught Error: Galeri envanterin dolu (45/45). Yeni araç almak için garajında yer aç.\n at handler';
    expect(userFacingErrorMessage(raw))
      .toBe('Galeri envanterin dolu (45/45). Yeni araç almak için garajında yer aç.');
  });

  test('sanitizes technical alert titles and bodies at the final display boundary', () => {
    expect(sanitizeAlertTitle('[CONVEX M(foo:bar)]')).toBe('İşlem tamamlanamadı');
    expect(sanitizeAlertMessage('[CONVEX M(foo:bar)] [Request ID: abc] Server Error Called by client'))
      .toBe('İşlem şu anda tamamlanamadı. Lütfen tekrar dene.');
    expect(sanitizeAlertMessage('Something went wrong in NativeModule'))
      .toBe('İşlem şu anda tamamlanamadı. Lütfen tekrar dene.');
    expect(sanitizeAlertMessage('Aracın piyasaya eklendi.')).toBe('Aracın piyasaya eklendi.');
  });
});
