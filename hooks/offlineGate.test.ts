import { describe, expect, it, vi } from 'vitest';

import { OfflineError, guardOfflineCall, isOfflineError } from './offlineGate';

describe('offline mutation kapısı', () => {
  it("'offline' iken sunucuya çağrı yapmadan OfflineError ile reddeder", async () => {
    const invoke = vi.fn(() => Promise.resolve('ok'));
    await expect(guardOfflineCall('offline', invoke)).rejects.toBeInstanceOf(OfflineError);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("'online' iken isteği geçirir ve sonucu döner", async () => {
    const invoke = vi.fn(() => Promise.resolve('tamam'));
    await expect(guardOfflineCall('online', invoke)).resolves.toBe('tamam');
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("'unknown' (ilk ölçüm gelmeden) engellemez — yanlış pozitif yok", async () => {
    const invoke = vi.fn(() => Promise.resolve(42));
    await expect(guardOfflineCall('unknown', invoke)).resolves.toBe(42);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('isOfflineError yalnızca OfflineError için true döner', () => {
    expect(isOfflineError(new OfflineError())).toBe(true);
    expect(isOfflineError(new Error('başka'))).toBe(false);
  });
});
