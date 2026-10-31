import { v } from 'convex/values';
import { mutation } from './functions';
import { query } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { calendarWeekWindow } from './lib/calendar';
import { recordAdminAction, requireAdmin } from './lib/admin';
import { MAX_WEEKLY_BRAND_CHANGES, weekBrandChanges } from './lib/weeklyBrandCore';

const summaryValidator = v.object({
  weekKey: v.number(), brands: v.array(v.object({ brand: v.string(), available: v.number() })),
  candidates: v.array(v.object({ brand: v.string(), available: v.number() })),
  changes: v.array(v.object({ oldBrand: v.string(), newBrand: v.string(), reason: v.string(), changedByName: v.string(), changedAt: v.number() })),
});

async function availabilityByBrand(ctx: QueryCtx | MutationCtx) {
  // Marka başına tek materialized sayaç kullanılır; çok sayıda düşük adetli
  // modeli olan markalar artık aday havuzunda eksik hesaplanmaz.
  const rows = await ctx.db.query('marketBrandAggregations').withIndex('by_count').order('desc').take(200);
  const totals = new Map<string, number>();
  for (const row of rows) if (row.count > 0) totals.set(row.brand, row.count);
  return totals;
}

export const current = query({
  args: { refreshKey: v.optional(v.number()) }, returns: v.union(v.null(), summaryValidator),
  handler: async (ctx, args) => {
    void args.refreshKey;
    await requireAdmin(ctx);
    const { weekKey } = calendarWeekWindow(Date.now());
    const [week, totals, changes] = await Promise.all([
      ctx.db.query('weeklyBrandWeeks').withIndex('by_weekKey', q => q.eq('weekKey', weekKey)).unique(),
      availabilityByBrand(ctx),
      ctx.db.query('weeklyBrandChanges').withIndex('by_week_changedAt', q => q.eq('weekKey', weekKey)).order('desc').take(20),
    ]);
    if (!week) return null;
    return {
      weekKey,
      brands: week.brands.map((brand, index) => ({ brand, available: totals.get(brand) ?? week.availableAtStart[index] ?? 0 })),
      candidates: [...totals].filter(([brand, count]) => count >= 2 && !week.brands.includes(brand))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr')).slice(0, 100)
        .map(([brand, available]) => ({ brand, available })),
      changes: changes.map(change => ({ oldBrand: change.oldBrand, newBrand: change.newBrand, reason: change.reason,
        changedByName: change.changedByName, changedAt: change.changedAt })),
    };
  },
});

export const replace = mutation({
  args: { oldBrand: v.string(), newBrand: v.string(), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const oldBrand = args.oldBrand.trim();
    const newBrand = args.newBrand.trim();
    const reason = args.reason.trim().slice(0, 200);
    if (!oldBrand || !newBrand || oldBrand === newBrand) throw new Error('Eski ve yeni marka farklı olmalıdır.');
    if (reason.length < 5) throw new Error('Değişiklik gerekçesi en az 5 karakter olmalıdır.');
    const { weekKey } = calendarWeekWindow(Date.now());
    const week = await ctx.db.query('weeklyBrandWeeks').withIndex('by_weekKey', q => q.eq('weekKey', weekKey)).unique();
    if (!week) throw new Error('Bu hafta için marka görevi henüz oluşmadı.');
    if ((await weekBrandChanges(ctx, weekKey)).length >= MAX_WEEKLY_BRAND_CHANGES) {
      throw new Error('Bu hafta için marka değişikliği sınırına ulaşıldı.');
    }
    const index = week.brands.indexOf(oldBrand);
    if (index < 0) throw new Error('Değiştirilecek marka bu haftanın görevinde değil.');
    if (week.brands.includes(newBrand)) throw new Error('Yeni marka zaten bu haftanın görevinde.');
    const totals = await availabilityByBrand(ctx);
    // Arama havuzunun dışında elle yazılan bir marka için kesin toplamı marka
    // indeksinden hesapla; yönetici geçerli bir markayı sırf aday sayfasında
    // görünmediği için seçemez durumda kalmasın.
    let newAvailable = totals.get(newBrand);
    if (newAvailable === undefined) {
      const row = await ctx.db.query('marketBrandAggregations').withIndex('by_brand', q => q.eq('brand', newBrand)).unique();
      newAvailable = Math.max(0, row?.count ?? 0);
    }
    if (newAvailable < 2) throw new Error('Yeni markada en az 2 aktif araç olmalıdır.');
    const brands = [...week.brands];
    const availableAtStart = [...week.availableAtStart];
    const oldAvailable = availableAtStart[index] ?? 0;
    brands[index] = newBrand;
    availableAtStart[index] = newAvailable;
    const now = Date.now();
    await ctx.db.patch(week._id, { brands, availableAtStart });
    await ctx.db.insert('weeklyBrandChanges', { weekKey, oldBrand, newBrand, oldAvailable, newAvailable,
      reason, changedBy: admin._id, changedByName: admin.displayName, changedAt: now });
    await recordAdminAction(ctx, admin, { action: 'replace_weekly_brand', detail: `${weekKey}; ${oldBrand} -> ${newBrand}; ${reason}` });
    return null;
  },
});
