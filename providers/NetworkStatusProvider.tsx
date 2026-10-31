import { useConvexConnectionState } from 'convex/react';
import { resolveNetworkStatus } from '@/lib/networkStatus';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

export type NetworkStatus = 'unknown' | 'online' | 'offline';

type NetworkStatusContextValue = {
  status: NetworkStatus;
  isOffline: boolean;
};

const NetworkStatusContext = createContext<NetworkStatusContextValue | null>(null);

export function networkStatusFromState(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>): NetworkStatus {
  if (state.isConnected === false || state.isInternetReachable === false) return 'offline';
  if (state.isConnected === true) return 'online';
  return 'unknown';
}

// Tek abonelik hem iOS hem Android'de ağ durumunu bütün uygulamaya dağıtır.
// "unknown" ilk native ölçüm gelmeden çevrimdışı uyarısının yanıp sönmesini önler.
export function NetworkStatusProvider({ children }: { children: ReactNode }) {
  const { isWebSocketConnected } = useConvexConnectionState();
  const [nativeStatus, setStatus] = useState<NetworkStatus>('unknown');

  useEffect(() => NetInfo.addEventListener((state) => {
    setStatus(networkStatusFromState(state));
  }), []);

  const status = resolveNetworkStatus(nativeStatus, isWebSocketConnected);
  const value = useMemo(() => ({ status, isOffline: status === 'offline' }), [status]);
  return <NetworkStatusContext.Provider value={value}>{children}</NetworkStatusContext.Provider>;
}

export function useNetworkStatus() {
  const value = useContext(NetworkStatusContext);
  if (!value) throw new Error('useNetworkStatus must be used inside NetworkStatusProvider.');
  return value;
}

// Provider dışında da güvenle çağrılabilir (ör. test/izole bileşen). Sağlayıcı yoksa
// 'unknown'/isOffline:false döner — çökmez, çevrimdışı davranışını tetiklemez.
const OFFLINE_UNKNOWN: NetworkStatusContextValue = { status: 'unknown', isOffline: false };
export function useNetworkStatusOptional(): NetworkStatusContextValue {
  return useContext(NetworkStatusContext) ?? OFFLINE_UNKNOWN;
}
