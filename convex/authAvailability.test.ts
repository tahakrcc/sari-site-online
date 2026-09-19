import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

describe('eski kullanıcı adı uygunluk endpointi', () => {
  it('hesap varlığını sızdırmadan geçerli kullanıcı adlarını kayıt akışına bırakır', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: 'mevcut_kullanici',
      });
    });

    const existing = await t.mutation(api.authAvailability.isUsernameAvailable, { username: 'mevcut_kullanici' });
    const missing = await t.mutation(api.authAvailability.isUsernameAvailable, { username: 'yeni_kullanici' });

    expect(existing).toEqual({ ok: true, available: true });
    expect(missing).toEqual(existing);
  });

  it('geçersiz ve sistem kullanıcı adlarını reddeder', async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.authAvailability.isUsernameAvailable, { username: 'x' }))
      .resolves.toEqual({ ok: true, available: false });
    await expect(t.mutation(api.authAvailability.isUsernameAvailable, { username: 'sistempazari' }))
      .resolves.toEqual({ ok: true, available: false });
  });
});
