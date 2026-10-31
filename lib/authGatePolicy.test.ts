import { describe, expect, it } from 'vitest';

import { resolveAuthGateMode } from './authGatePolicy';

const base = {
  localeReady: true,
  authLoading: false,
  isAuthenticated: false,
  wasAuthenticated: false,
  socketConnected: true,
  networkStatus: 'online' as const,
};

describe('çevrimdışı oturum kapısı', () => {
  it('yerel yasal metinleri sunucu yanıtı beklemeden açar', () => {
    expect(resolveAuthGateMode({
      ...base,
      pathname: '/legal',
      localeReady: false,
      authLoading: true,
      authWaitTimedOut: true,
      socketConnected: false,
      networkStatus: 'offline',
      hasAuthToken: false,
    })).toBe('public-legal');
  });
  it('silinen kimlik belirteciyle çevrimdışı eski hesabı açık tutmaz', () => {
    expect(resolveAuthGateMode({ ...base, wasAuthenticated: true, hasAuthToken: false, networkStatus: 'offline', socketConnected: false })).toBe('offline-start');
    expect(resolveAuthGateMode({ ...base, wasAuthenticated: true, isAuthenticated: true, hasAuthToken: false })).toBe('unauthenticated');
  });
  it('uçak modunda doğrulanmış oyunu sökmeden açık tutar', () => {
    expect(resolveAuthGateMode({
      ...base,
      wasAuthenticated: true,
      socketConnected: false,
      networkStatus: 'offline',
    })).toBe('authenticated');
  });

  it('geçici kimlik yenilemesinde tam ekran yükleyiciye dönmez', () => {
    expect(resolveAuthGateMode({
      ...base,
      authLoading: true,
      wasAuthenticated: true,
      socketConnected: false,
    })).toBe('authenticated');
  });

  it('uygulama çevrimdışı açıldıysa hareketli yükleyici yerine sabit durum gösterir', () => {
    expect(resolveAuthGateMode({
      ...base,
      socketConnected: false,
      networkStatus: 'offline',
    })).toBe('offline-start');
  });

  it('bağlantı varken gerçek çıkışı giriş ekranına taşır', () => {
    expect(resolveAuthGateMode({
      ...base,
      wasAuthenticated: true,
    })).toBe('unauthenticated');
  });

  it('ilk oturum doğrulanırken normal yükleme durumunu kullanır', () => {
    expect(resolveAuthGateMode({
      ...base,
      authLoading: true,
      socketConnected: false,
      networkStatus: 'unknown',
    })).toBe('auth-loading');
  });

  it('sunucuya ulaşılamayan ilk açılışta sonsuz yükleyici yerine bağlantı durumunu gösterir', () => {
    expect(resolveAuthGateMode({
      ...base,
      authLoading: true,
      authWaitTimedOut: true,
      socketConnected: false,
      networkStatus: 'online',
    })).toBe('connection-unavailable');
  });

  it('soket bağlı görünse bile kimlik doğrulaması yanıt vermiyorsa sonsuz beklemez', () => {
    expect(resolveAuthGateMode({
      ...base,
      authLoading: true,
      authWaitTimedOut: true,
      socketConnected: true,
      networkStatus: 'online',
    })).toBe('connection-unavailable');
  });

  it('zaman aşımı olsa bile açılmış oturumu ekrandan atmaz', () => {
    expect(resolveAuthGateMode({
      ...base,
      authLoading: true,
      authWaitTimedOut: true,
      wasAuthenticated: true,
      socketConnected: false,
    })).toBe('authenticated');
  });
});
