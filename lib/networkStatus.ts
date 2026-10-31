// A live server socket is stronger evidence than stale simulator reachability.
// Never use cached query data as proof of a current connection.
export function resolveNetworkStatus(nativeStatus: 'unknown' | 'online' | 'offline', serverConnected: boolean) {
  return serverConnected ? 'online' : nativeStatus;
}
