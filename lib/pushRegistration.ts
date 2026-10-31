export type PushRegistrationActions = {
  getToken: () => Promise<string>;
  readTokens: (accountId: string) => Promise<string[]>;
  writeTokens: (accountId: string, tokens: string[]) => Promise<void>;
  register: (args: { token: string; previousToken?: string }) => Promise<{ registered: boolean }>;
  unregister: (args: { token: string }) => Promise<{ removed: boolean }>;
  clearUncachedTokens: () => Promise<unknown>;
  wasUncachedTokenCleanupDone: (accountId: string) => Promise<boolean>;
  markUncachedTokenCleanupDone: (accountId: string) => Promise<void>;
};

// Cache before the mutation: a permission change or app kill must not make a
// token that may have reached the server impossible to remove later.
export async function registerPushForAccount(accountId: string, actions: Pick<PushRegistrationActions, 'getToken' | 'readTokens' | 'writeTokens' | 'register' | 'unregister'>): Promise<string> {
  if (!accountId) throw new Error('Push kaydı için oyuncu hesabı bulunamadı.');
  const token = await actions.getToken();
  if (!token) throw new Error('Cihaz bildirim tokenı alınamadı.');
  const previousTokens = await actions.readTokens(accountId);
  await actions.writeTokens(accountId, [token, ...previousTokens.filter((value) => value !== token)]);
  const previousToken = previousTokens.find((value) => value !== token);
  const result = await actions.register({ token, previousToken });
  if (!result.registered) throw new Error('Bildirim tokenı sunucuya kaydedilemedi.');
  for (const staleToken of previousTokens.filter((value) => value !== token)) {
    await actions.unregister({ token: staleToken });
  }
  await actions.writeTokens(accountId, [token]);
  return token;
}

// Uses the cached token, so removal still works after the OS revokes permission
// and getExpoPushTokenAsync can no longer be called successfully.
export async function unregisterPushForAccount(accountId: string, actions: Pick<PushRegistrationActions, 'readTokens' | 'writeTokens' | 'unregister' | 'clearUncachedTokens' | 'wasUncachedTokenCleanupDone' | 'markUncachedTokenCleanupDone'>): Promise<void> {
  if (!accountId) return;
  const tokens = await actions.readTokens(accountId);
  if (!tokens.length && !await actions.wasUncachedTokenCleanupDone(accountId)) {
    // Older app versions registered on the server without writing this cache.
    // With permission revoked we cannot recover that device's token; clear the
    // account's old registrations once so opting out reliably stops delivery.
    await actions.clearUncachedTokens();
    await actions.markUncachedTokenCleanupDone(accountId);
    return;
  }
  for (const token of tokens) {
    await actions.unregister({ token });
    await actions.writeTokens(accountId, tokens.slice(tokens.indexOf(token) + 1));
  }
  if (tokens.length) await actions.markUncachedTokenCleanupDone(accountId);
}
