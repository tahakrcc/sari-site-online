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
});
