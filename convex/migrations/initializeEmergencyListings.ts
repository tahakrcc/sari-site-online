import { internalMutation } from '../_generated/server';
import { defaults } from '../emergencyListings';
import { v } from 'convex/values';

// Eklemeli şema: eski ilanlarda kind yoktur ve normal ilan olarak kalırlar.
// Tekrar çalıştırılması mevcut yönetici ayarlarını değiştirmez.
export const run = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const exists = await ctx.db.query('emergencySettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
    if (!exists) await ctx.db.insert('emergencySettings', { key: 'default', ...defaults, nextRunAt: 0, dayKey: '', generatedToday: 0 });
    return null;
  },
});
