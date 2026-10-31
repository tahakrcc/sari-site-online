// Convex Auth stores its credentials under a key scoped to the deployment URL.
// Keep recovery limited to the current deployment, so switching between local
// and production servers cannot erase another session.
export function authSessionStorageKeys(address: string): string[] {
  const namespace = address.replace(/[^a-zA-Z0-9]/g, '');
  return [
    `__convexAuthJWT_${namespace}`,
    `__convexAuthRefreshToken_${namespace}`,
    `__convexAuthServerStateFetchTime_${namespace}`,
  ];
}
