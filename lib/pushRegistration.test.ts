import { describe, expect, test, vi } from 'vitest';

import { registerPushForAccount, unregisterPushForAccount, type PushRegistrationActions } from './pushRegistration';

const TOKEN_A = 'ExpoPushToken[aaaaaaaa]';
const TOKEN_B = 'ExpoPushToken[bbbbbbbb]';

function fixture(initial: Record<string, string[]> = {}) {
  const cache = new Map(Object.entries(initial));
  const cleaned = new Set<string>();
  const actions: PushRegistrationActions = {
    getToken: vi.fn(async () => TOKEN_A),
    readTokens: vi.fn(async (accountId) => cache.get(accountId) ?? []),
    writeTokens: vi.fn(async (accountId, tokens) => { cache.set(accountId, tokens); }),
    register: vi.fn(async () => ({ registered: true })),
    unregister: vi.fn(async () => ({ removed: true })),
    clearUncachedTokens: vi.fn(async () => undefined),
    wasUncachedTokenCleanupDone: vi.fn(async (accountId) => cleaned.has(accountId)),
    markUncachedTokenCleanupDone: vi.fn(async (accountId) => { cleaned.add(accountId); }),
  };
  return { cache, actions };
}

describe('hesaba bağlı push token kaydı', () => {
  test('sunucuya kayıttan önce token saklanır; ağ hatasında sonraki kaldırma için korunur', async () => {
    const { cache, actions } = fixture();
    actions.register = vi.fn(async () => {
      expect(cache.get('player-a')).toEqual([TOKEN_A]);
      throw new Error('offline');
    });

    await expect(registerPushForAccount('player-a', actions)).rejects.toThrow('offline');
    expect(cache.get('player-a')).toEqual([TOKEN_A]);
  });

  test('izin sonradan kapanınca tokenı yeniden almadan yalnız doğru hesabın kaydını kaldırır', async () => {
    const { cache, actions } = fixture({ 'player-a': [TOKEN_A], 'player-b': [TOKEN_B] });
    await unregisterPushForAccount('player-a', actions);

    expect(actions.getToken).not.toHaveBeenCalled();
    expect(actions.unregister).toHaveBeenCalledExactlyOnceWith({ token: TOKEN_A });
    expect(cache.get('player-a')).toEqual([]);
    expect(cache.get('player-b')).toEqual([TOKEN_B]);
  });

  test('kaldırma başarısızsa token sonraki deneme için saklanır', async () => {
    const { cache, actions } = fixture({ 'player-a': [TOKEN_A] });
    actions.unregister = vi.fn(async () => { throw new Error('offline'); });

    await expect(unregisterPushForAccount('player-a', actions)).rejects.toThrow('offline');
    expect(cache.get('player-a')).toEqual([TOKEN_A]);
  });

  test('token yenilendiğinde önceki kayıt temizlenir ve yeni token tek başına kalır', async () => {
    const { cache, actions } = fixture({ 'player-a': [TOKEN_A] });
    actions.getToken = vi.fn(async () => TOKEN_B);

    await expect(registerPushForAccount('player-a', actions)).resolves.toBe(TOKEN_B);
    expect(actions.register).toHaveBeenCalledExactlyOnceWith({ token: TOKEN_B, previousToken: TOKEN_A });
    expect(actions.unregister).toHaveBeenCalledExactlyOnceWith({ token: TOKEN_A });
    expect(cache.get('player-a')).toEqual([TOKEN_B]);
  });

  test('eski kurulumda yerel token yoksa sunucu kayıtlarını bir kez temizler', async () => {
    const { actions } = fixture();
    await unregisterPushForAccount('player-a', actions);
    await unregisterPushForAccount('player-a', actions);
    expect(actions.clearUncachedTokens).toHaveBeenCalledTimes(1);
    expect(actions.unregister).not.toHaveBeenCalled();
  });

  test('eski kayıt temizliği ağ hatasında işaretlenmez ve yeniden denenir', async () => {
    const { actions } = fixture();
    actions.clearUncachedTokens = vi.fn(async () => { throw new Error('offline'); });
    await expect(unregisterPushForAccount('player-a', actions)).rejects.toThrow('offline');
    expect(actions.markUncachedTokenCleanupDone).not.toHaveBeenCalled();
  });
});
