import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { internalMutation } from '../_generated/server';
import { publicBuyerName } from '../lib/trade';

// Eski sürüm, yönetici bir araç aldığında son sahiplik kaydını yanlışlıkla
// "Sistem Pazarı" yazıyordu. Mevcut sahibin araç üzerindeki doğru adıyla düzeltir.
//
// Tek transaction'da bütün tabloyu toplamak yerine cursor ile sayfalar; önce
// araçlar, sonra işlemler işlenir. Yarıda kesilse de kaldığı yerden devam eder
// ve tekrar çalıştırmak yalnız hâlâ yanlış olan kayıtları düzeltir (idempotent).
const BATCH = 100;
const continueMigration = makeFunctionReference<
  'mutation',
  { phase?: 'vehicles' | 'transactions'; cursor?: string },
  { phase: 'vehicles' | 'transactions' | 'done'; scanned: number; fixed: number; isDone: boolean }
>('migrations/fixAdminOwnershipHistory:run');

export const run = internalMutation({
  args: {
    phase: v.optional(v.union(v.literal('vehicles'), v.literal('transactions'))),
    cursor: v.optional(v.string()),
  },
  returns: v.object({
    phase: v.union(v.literal('vehicles'), v.literal('transactions'), v.literal('done')),
    scanned: v.number(),
    fixed: v.number(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const phase = args.phase ?? 'vehicles';

    if (phase === 'vehicles') {
      const page = await ctx.db.query('vehicles').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
      let fixed = 0;
      for (const vehicle of page.page) {
        let changed = false;
        const ownershipHistory = [];
        for (const [index, record] of vehicle.ownershipHistory.entries()) {
          const isCurrent = index === vehicle.ownershipHistory.length - 1 && record.releasedAt === undefined;
          if (isCurrent && record.ownerId === vehicle.ownerId && record.ownerName === 'Sistem Pazarı' && vehicle.ownerName !== 'Sistem Pazarı') {
            changed = true;
            ownershipHistory.push({ ...record, ownerType: vehicle.ownerType, ownerName: vehicle.ownerName });
            continue;
          }
          if (record.ownerType === 'player') {
            const ownerId = ctx.db.normalizeId('players', record.ownerId);
            const owner = ownerId ? await ctx.db.get(ownerId) : null;
            if (owner && owner.role !== 'player') {
              const alias = publicBuyerName(owner, vehicle.gameId);
              ownershipHistory.push({ ...record, ownerName: alias });
              changed ||= record.ownerName !== alias;
              continue;
            }
          }
          ownershipHistory.push(record);
        }
        let ownerName = vehicle.ownerName;
        if (vehicle.ownerType === 'player') {
          const ownerId = ctx.db.normalizeId('players', vehicle.ownerId);
          const owner = ownerId ? await ctx.db.get(ownerId) : null;
          if (owner && owner.role !== 'player') ownerName = publicBuyerName(owner, vehicle.gameId);
        }
        if (changed || ownerName !== vehicle.ownerName) { await ctx.db.patch(vehicle._id, { ownershipHistory, ownerName }); fixed += 1; }
      }
      if (!page.isDone) {
        await ctx.scheduler.runAfter(0, continueMigration, { phase: 'vehicles', cursor: page.continueCursor });
        return { phase: 'vehicles' as const, scanned: page.page.length, fixed, isDone: false };
      }
      // Araçlar bitti → işlemler fazına geç.
      await ctx.scheduler.runAfter(0, continueMigration, { phase: 'transactions' });
      return { phase: 'vehicles' as const, scanned: page.page.length, fixed, isDone: false };
    }

    const page = await ctx.db.query('transactions').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    let fixed = 0;
    for (const transaction of page.page) {
      if (transaction.buyerType !== 'player') continue;
      const buyerId = ctx.db.normalizeId('players', transaction.buyerId);
      const buyer = buyerId ? await ctx.db.get(buyerId) : null;
      if (!buyer || buyer.role === 'player') continue;
      const buyerName = publicBuyerName(buyer, transaction.vehicleGameId);
      if (transaction.buyerName !== buyerName) { await ctx.db.patch(transaction._id, { buyerName }); fixed += 1; }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueMigration, { phase: 'transactions', cursor: page.continueCursor });
      return { phase: 'transactions' as const, scanned: page.page.length, fixed, isDone: false };
    }
    return { phase: 'done' as const, scanned: page.page.length, fixed, isDone: true };
  },
});
