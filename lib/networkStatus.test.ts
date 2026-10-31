import { describe, it, expect } from 'vitest';
import { resolveNetworkStatus } from './networkStatus';
describe('network status evidence', () => {
  it('uses a live server connection despite stale native offline state', () => {
    expect(resolveNetworkStatus('offline', true)).toBe('online');
  });
  it('shows offline again after the socket disconnects', () => {
    expect(resolveNetworkStatus('offline', false)).toBe('offline');
  });
  it('does not mislabel server downtime as no internet', () => {
    expect(resolveNetworkStatus('online', false)).toBe('online');
    expect(resolveNetworkStatus('unknown', false)).toBe('unknown');
  });
});
