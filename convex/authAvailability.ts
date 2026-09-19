import { v } from 'convex/values';

import { mutation } from './_generated/server';
import { isSystemUsername } from './lib/systemAccounts';
import { normalizeUsername, usernameRegistrationError } from '../shared/usernamePolicy';

// Eski mobil sürümler kayıt göndermeden önce bu fonksiyonu çağırıyor. Endpoint'i
// kaldırmak bu sürümleri render hata sınırına düşürdüğü için geriye uyumluluk
// amacıyla koruyoruz. Geçerli adlarda veritabanına bakmadan her zaman `true`
// döner; böylece hesap varlığını sızdırmaz. Asıl benzersizlik kontrolü kayıt
// mutation'ında atomik olarak yapılır.
export const isUsernameAvailable = mutation({
  args: { username: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), available: v.boolean() }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (_ctx, args) => {
    const username = normalizeUsername(args.username);
    const valid = !usernameRegistrationError(username) && !isSystemUsername(username);
    return { ok: true as const, available: valid };
  },
});
