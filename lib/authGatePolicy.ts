import type { NetworkStatus } from '@/providers/NetworkStatusProvider';

export type AuthGateMode =
  | 'public-legal'
  | 'locale-loading'
  | 'auth-loading'
  | 'connection-unavailable'
  | 'offline-start'
  | 'authenticated'
  | 'unauthenticated';

type AuthGatePolicyInput = {
  pathname?: string;
  localeReady: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  wasAuthenticated: boolean;
  socketConnected: boolean;
  networkStatus: NetworkStatus;
  authWaitTimedOut?: boolean;
  hasAuthToken?: boolean;
};

export function resolveAuthGateMode({
  pathname,
  localeReady,
  authLoading,
  isAuthenticated,
  wasAuthenticated,
  socketConnected,
  networkStatus,
  authWaitTimedOut = false,
  hasAuthToken = true,
}: AuthGatePolicyInput): AuthGateMode {
  // Legal documents are bundled with the app and must stay readable even
  // during startup, authentication refresh, or a temporary server outage.
  if (pathname === '/legal') return 'public-legal';
  if (!localeReady) return 'locale-loading';
  if (isAuthenticated && hasAuthToken) return 'authenticated';

  // Daha önce doğrulanmış oturumu geçici ağ/kimlik yenilemesi sırasında sökme.
  // Bu, mevcut Expo Router ekranını ve kaydırma konumunu da yerinde tutar.
  if (hasAuthToken && wasAuthenticated && (authLoading || networkStatus === 'offline' || !socketConnected)) {
    return 'authenticated';
  }

  if (networkStatus === 'offline') return 'offline-start';
  if (authLoading && authWaitTimedOut) return 'connection-unavailable';
  if (authLoading) return 'auth-loading';
  return 'unauthenticated';
}
