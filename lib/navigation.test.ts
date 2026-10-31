import { beforeEach, describe, expect, it } from 'vitest';

import {
  claimNavigation,
  duplicateBackCount,
  isRouteActive,
  normalizeRoutePath,
  resetNavigationGateForTests,
  resolveNavigationTarget,
  settleNavigation,
} from './navigationPolicy';

describe('merkezi gezinme kuralları', () => {
  beforeEach(resetNavigationGateForTests);

  it('sekme gruplarını ve sondaki bölü işaretini aynı rota sayar', () => {
    expect(normalizeRoutePath('/(tabs)/messages/')).toBe('/messages');
    expect(isRouteActive('/notifications', '/notifications')).toBe(true);
  });

  it('dinamik rota nesnesini gerçek ekran yoluna dönüştürür', () => {
    expect(resolveNavigationTarget({ pathname: '/offer/[id]', params: { id: 'SSO-42' } })).toMatchObject({
      pathname: '/offer/SSO-42',
      hasQueryParams: false,
    });
  });

  it('eski teklif yolunu ve işlem kimlikli bildirim yolunu aynı ekrana yönlendirir', () => {
    expect(resolveNavigationTarget('/offer/SSO-42')).toMatchObject({
      pathname: '/offer/SSO-42', params: {}, hasQueryParams: false,
    });
    expect(resolveNavigationTarget('/offer/SSO-42?offerId=offer-9')).toMatchObject({
      pathname: '/offer/SSO-42', params: { offerId: 'offer-9' }, hasQueryParams: true,
    });
  });

  it('rota parametrelerini yeni ekran kopyası olarak değil aynı ekran olarak tanır', () => {
    const target = resolveNavigationTarget({ pathname: '/(tabs)/messages', params: { tab: 'support' } });
    expect(target.pathname).toBe('/messages');
    expect(target.params).toEqual({ tab: 'support' });
    expect(target.hasQueryParams).toBe(true);
  });

  it('hızlı yinelenen komutu engeller, rota açılınca kilidi kaldırır', () => {
    expect(claimNavigation('/reviews', 1_000)).toBe(true);
    expect(claimNavigation('/reviews', 1_200)).toBe(false);
    settleNavigation('/reviews');
    expect(claimNavigation('/reviews', 1_300)).toBe(true);
  });

  it('geçiş sürerken farklı hedefe giden ikinci komutu da engeller', () => {
    expect(claimNavigation('/listing/ILAN-1', 1_000)).toBe(true);
    expect(claimNavigation('/reviews', 1_100)).toBe(false);
    settleNavigation('/listing/ILAN-1');
    expect(claimNavigation('/reviews', 1_200)).toBe(true);
  });

  it('geri ve kapatma kilidini ilk rota değişiminde kaldırır', () => {
    expect(claimNavigation('__back__', 1_000)).toBe(true);
    expect(claimNavigation('__back__', 1_100)).toBe(false);
    settleNavigation('/listing/ILAN-1');
    expect(claimNavigation('__dismiss__', 1_200)).toBe(true);
  });

  it('başarısız kalan geçişte zaman aşımından sonra tekrar izin verir', () => {
    expect(claimNavigation('/reviews', 1_000)).toBe(true);
    expect(claimNavigation('/reviews', 1_699)).toBe(false);
    expect(claimNavigation('/reviews', 1_700)).toBe(true);
  });

  it('üst üste biriken aynı ekranları tek geri hareketiyle aşar', () => {
    const state = { index: 0, routes: [{ name: 'root', state: { index: 4, routes: [
      { name: 'index' }, { name: 'tk-shop' }, { name: 'tk-shop' }, { name: 'tk-shop' }, { name: 'tk-shop' },
    ] } }] };
    expect(duplicateBackCount(state)).toBe(4);
  });

  it('farklı sandık parametrelerini aynı ekran kopyası saymaz', () => {
    expect(duplicateBackCount({ index: 2, routes: [
      { name: 'tk-shop' },
      { name: 'tk-chest', params: { tier: 'city' } },
      { name: 'tk-chest', params: { tier: 'garage' } },
    ] })).toBe(1);
  });
});
