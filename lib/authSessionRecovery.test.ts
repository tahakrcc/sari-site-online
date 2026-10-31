import { describe, expect, it } from 'vitest';
import { authSessionStorageKeys } from './authSessionRecovery';

describe('auth session recovery', () => {
  it('clears only keys belonging to the current Convex deployment', () => {
    expect(authSessionStorageKeys('http://127.0.0.1:3210')).toEqual([
      '__convexAuthJWT_http1270013210',
      '__convexAuthRefreshToken_http1270013210',
      '__convexAuthServerStateFetchTime_http1270013210',
    ]);
    expect(authSessionStorageKeys('https://example.convex.cloud')[0]).not.toBe(
      authSessionStorageKeys('http://127.0.0.1:3210')[0],
    );
  });
});
