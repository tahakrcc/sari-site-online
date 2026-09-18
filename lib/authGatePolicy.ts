import type { NetworkStatus } from '@/providers/NetworkStatusProvider';

export type AuthGateMode = 'locale-loading' | 'auth-loading' | 'offline-start' | 'authenticated' | 'unauthenticated';

type AuthGatePolicyInput = {
  localeReady: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  wasAuthenticated: boolean;
  socketConnected: boolean;
  networkStatus: NetworkStatus;
};

export function resolveAuthGateMode({
  localeReady,
  authLoading,
  isAuthenticated,
  wasAuthenticated,
  socketConnected,
  networkStatus,
}: AuthGatePolicyInput): AuthGateMode {
  if (!localeReady) return 'locale-loading';
  if (isAuthenticated) return 'authenticated';

  // Daha önce doğrulanmış oturumu geçici ağ/kimlik yenilemesi sırasında sökme.
  // Bu, mevcut Expo Router ekranını ve kaydırma konumunu da yerinde tutar.
  if (wasAuthenticated && (authLoading || networkStatus === 'offline' || !socketConnected)) {
    return 'authenticated';
  }

  if (networkStatus === 'offline') return 'offline-start';
  if (authLoading) return 'auth-loading';
  return 'unauthenticated';
}
