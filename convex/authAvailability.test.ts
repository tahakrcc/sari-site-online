import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('Auth username availability', () => {
  test('accepts a valid unused normalized username', async () => {
    const t = convexTest(schema, modules);

    await expect(
      t.mutation(api.authAvailability.isUsernameAvailable, { username: '  Yeni_Oyuncu  ' }),
    ).resolves.toEqual({ ok: true, available: true });
  });

  test('rejects an existing password account before sign-up', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'taha' }));
    await t.run((ctx) =>
      ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: 'taha',
        secret: 'test-hash',
      }),
    );

    await expect(
      t.mutation(api.authAvailability.isUsernameAvailable, { username: 'TAHA' }),
    ).resolves.toEqual({ ok: true, available: false });
  });

  test('rejects invalid and reserved system usernames', async () => {
    const t = convexTest(schema, modules);

    await expect(t.mutation(api.authAvailability.isUsernameAvailable, { username: 'a' })).resolves.toEqual({ ok: true, available: false });
    await expect(
      t.mutation(api.authAvailability.isUsernameAvailable, { username: 'sistempazari' }),
    ).resolves.toEqual({ ok: true, available: false });
  });

  test('limits repeated availability probes for the same username', async () => {
    const t = convexTest(schema, modules);
    const probe = () => t.mutation(api.authAvailability.isUsernameAvailable, { username: 'hedef_kullanici' });
    const results = [];
    for (let attempt = 0; attempt < 8; attempt += 1) results.push(await probe());
    // Kullanıcı adı sayımı (enumeration) sınırsız yapılamaz.
    expect(results.filter((result) => result.ok === false).length).toBeGreaterThan(0);
  });
});
