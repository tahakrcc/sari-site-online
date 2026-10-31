import { expect, it } from 'vitest';
import { friendlyAdError } from './rewardedAdError';

it('classifies SDK codes even when the message is empty', () => {
  expect(friendlyAdError({ code: 'googleMobileAds/no-fill' })).toContain('reklam bulunamadı');
  expect(friendlyAdError({ code: 'network-error' })).toContain('Bağlantı');
  expect(friendlyAdError({ code: 'invalid-request' })).toContain('yapılandırması');
  expect(friendlyAdError(new Error('consent unavailable'))).toContain('izin');
  expect(friendlyAdError({ code: 'timeout' })).toContain('Hakkın harcanmadı');
});
