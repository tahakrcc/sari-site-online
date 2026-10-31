import { internalMutation } from './functions';
import { v } from 'convex/values';
import { getAuthUserId } from '@convex-dev/auth/server';

import { internalQuery } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { insertNotification } from './lib/commonCounters';

// Hesap kurtarma kodunun veri katmanı. Action'lar (convex/accountRecovery.ts)
// bu dosyayı çağırır. Ayrı dosyada durmasının nedeni teknik: action'ların kendi
// dosyalarındaki internal fonksiyonları çağırması Convex'in üretilen `api`
// tiplerinde döngüsel çıkarıma yol açar.
const PROVIDER = 'password';

export const userIdForUsername = internalQuery({
  args: { username: v.string() },
  returns: v.union(v.id('users'), v.null()),
  handler: async (ctx, args) => {
    const account = await ctx.db
      .query('authAccounts')
      .withIndex('providerAndAccountId', (q) =>
        q.eq('provider', PROVIDER).eq('providerAccountId', args.username),
      )
      .unique();
    return account?.userId ?? null;
  },
});

// Kullanılmamış kodun özetini döner. Kullanılmış ya da hiç yoksa null.
export const storedCodeHash = internalQuery({
  args: { userId: v.id('users') },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();
    if (!row || row.usedAt !== undefined) return null;
    return row.codeHash;
  },
});

export const currentUserIdentity = internalQuery({
  args: {},
  returns: v.union(
    v.object({ userId: v.id('users'), username: v.string(), hasCode: v.boolean() }),
    v.null(),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user?.email) return null;
    const row = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    return { userId, username: user.email, hasCode: Boolean(row && row.usedAt === undefined) };
  },
});

export const replaceCode = internalMutation({
  args: { userId: v.id('users'), codeHash: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    await ctx.db.insert('accountRecoveryCodes', {
      userId: args.userId,
      codeHash: args.codeHash,
      createdAt: Date.now(),
    });
    return null;
  },
});

// Scrypt doğrulaması action içinde yapılır; fakat kodu tüketme kararı tek bir
// veritabanı işlemi olmalıdır. Aynı özeti eşzamanlı doğrulayan iki action'dan
// yalnızca biri bu mutation'dan başarılı dönebilir.
export const consumeVerifiedCode = internalMutation({
  args: {
    userId: v.id('users'),
    expectedCodeHash: v.string(),
    consumptionToken: v.string(),
    now: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();
    if (!row || row.usedAt !== undefined || row.codeHash !== args.expectedCodeHash) return false;
    await ctx.db.patch(row._id, { usedAt: args.now, consumedBy: args.consumptionToken });
    return true;
  },
});

export const replaceConsumedCode = internalMutation({
  args: {
    userId: v.id('users'),
    consumptionToken: v.string(),
    codeHash: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();
    if (!row?.usedAt || row.consumedBy !== args.consumptionToken) return false;
    await ctx.db.replace(row._id, {
      userId: args.userId,
      codeHash: args.codeHash,
      createdAt: Date.now(),
    });
    return true;
  },
});

// Kurtarma denemeleri hakkında hesap sahibini bilgilendiren bildirimler.
// Sahibi hâlâ giriş yapabiliyorsa (yalnızca kodu deneyen bir saldırgan varsa)
// durumu görür ve kodunu yenileyebilir.
async function playerForUsername(
  ctx: { db: { query: (table: 'players') => any } },
  username: string,
): Promise<Doc<'players'> | null> {
  return await ctx.db
    .query('players')
    .withIndex('by_username', (q: any) => q.eq('username', username))
    .unique();
}

export const notifyFailedAttempts = internalMutation({
  args: { username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await playerForUsername(ctx, args.username);
    if (!player) return null;
    await insertNotification(ctx, {
      playerId: player._id,
      type: 'security',
      title: 'Hesabında kurtarma denemesi var',
      message: 'Birisi hesabın için kurtarma kodunu tahmin etmeye çalıştı. Sen değilsen Profil > Kurtarma Kodu bölümünden kodunu yenile ve şifreni değiştir.',
      read: false,
      createdAt: Date.now(),
    });
    return null;
  },
});

export const notifyPasswordReset = internalMutation({
  args: { username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await playerForUsername(ctx, args.username);
    if (!player) return null;
    await insertNotification(ctx, {
      playerId: player._id,
      type: 'security',
      title: 'Şifren kurtarma koduyla değiştirildi',
      message: 'Hesabının şifresi kurtarma kodu kullanılarak değiştirildi ve tüm cihazlardaki oturumlar kapatıldı. Bu işlemi sen yapmadıysan hemen destek ile iletişime geç.',
      read: false,
      createdAt: Date.now(),
    });
    return null;
  },
});
