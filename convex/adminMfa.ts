import { v } from 'convex/values';

import { action, query } from './_generated/server';
import { currentPlayer } from './lib/players';

const retiredMessage = 'Mobil yönetim erişimi kaldırıldı. Güvenli web yönetim panelini kullanın.';

// 1.0.2 mobil istemcisi bu modülü hâlâ tanıyor. Eski MFA yetkisini yeniden
// açmak yerine güvenli biçimde erişimi reddeden, şekil-uyumlu yüzeyler sunulur.
export const status = query({
  args: {},
  returns: v.object({
    role: v.union(v.literal('player'), v.literal('admin'), v.literal('owner')),
    isPrivileged: v.boolean(),
    enabled: v.boolean(),
    verified: v.boolean(),
    verifiedUntil: v.optional(v.number()),
    recoveryCodesRemaining: v.number(),
  }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    return {
      role: player?.role ?? 'player',
      isPrivileged: false,
      enabled: false,
      verified: false,
      recoveryCodesRemaining: 0,
    };
  },
});

export const beginEnrollment = action({
  args: { currentPassword: v.string() },
  returns: v.object({
    secret: v.string(),
    otpauthUri: v.string(),
    recoveryCodes: v.array(v.string()),
    expiresAt: v.number(),
  }),
  handler: async () => { throw new Error(retiredMessage); },
});

export const confirmEnrollment = action({
  args: { code: v.string() },
  returns: v.object({ ok: v.literal(true), verifiedUntil: v.number() }),
  handler: async () => { throw new Error(retiredMessage); },
});

export const verifyChallenge = action({
  args: { code: v.string() },
  returns: v.object({ ok: v.literal(true), verifiedUntil: v.number(), recoveryCodesRemaining: v.number() }),
  handler: async () => { throw new Error(retiredMessage); },
});

export const setRole = action({
  args: {
    playerId: v.id('players'),
    role: v.union(v.literal('player'), v.literal('admin')),
    reason: v.string(),
  },
  returns: v.object({ role: v.union(v.literal('player'), v.literal('admin')), changed: v.boolean() }),
  handler: async () => { throw new Error(retiredMessage); },
});
