import { v } from 'convex/values';
import { internalQuery } from '../_generated/server';
import { internalMutation } from '../functions';

const BRANDS = ['Jaguor', 'Cupro', 'Alfa Romen', 'BVD', 'Cherio'] as const;

export const inspect = internalQuery({
  args: {},
  returns: v.array(v.object({ brand: v.string(), markets: v.array(v.object({
    id: v.id('brandMarkets'), price: v.number(), createdAt: v.number(),
  })) })),
  handler: async (ctx) => {
    const result = [];
    for (const brand of BRANDS) {
      const rows = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).take(3);
      result.push({ brand, markets: rows.map(row => ({ id: row._id, price: row.price, createdAt: row._creationTime })) });
    }
    return result;
  },
});

// The older records were the already-listed renamed brands. The newer records
// belonged to the original names and collided when the live rename ran.
export const repairOne = internalMutation({
  args: { brand: v.union(...BRANDS.map(brand => v.literal(brand))) },
  returns: v.object({ repaired: v.boolean(), convertedPositions: v.number() }),
  handler: async (ctx, { brand }) => {
    const rows = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).take(3);
    if (rows.length === 1) return { repaired: false, convertedPositions: 0 };
    if (rows.length !== 2) throw new Error(`${brand}: expected exactly two market records`);
    const [keep, remove] = rows;
    if (keep._creationTime >= remove._creationTime || remove.price <= keep.price * 1.5
      || remove.price >= keep.price * 4) {
      throw new Error(`${brand}: prices or creation order differ from the audited collision`);
    }
    const existingArchive = await ctx.db.query('brandMarketRepairArchives')
      .withIndex('by_originalId', q => q.eq('originalId', remove._id)).unique();
    if (existingArchive) throw new Error(`${brand}: duplicate archive`);

    // Only Alfa Romen has positions on both former instruments. Convert shares
    // bought at the high quote into an equivalent number at the retained quote.
    let convertedPositions = 0;
    if (brand === 'Alfa Romen') {
      const positions = await ctx.db.query('brandPositions').collect();
      const midpoint = (keep.price + remove.price) / 2;
      for (const position of positions) {
        if (position.brand !== brand || position.quantity <= 0
          || position.costBasis / position.quantity <= midpoint) continue;
        const quantity = Math.round(position.quantity * remove.price / keep.price);
        if (!Number.isSafeInteger(quantity) || quantity <= position.quantity) {
          throw new Error('Cannot safely convert high-quote position');
        }
        await ctx.db.patch(position._id, { quantity, updatedAt: Date.now() });
        convertedPositions += 1;
      }
    }

    await ctx.db.insert('brandMarketRepairArchives', {
      brand, originalId: remove._id, originalData: remove, archivedAt: Date.now(),
    });
    await ctx.db.patch(keep._id, {
      totalVolume: keep.totalVolume + remove.totalVolume,
      lastCandledVolume: keep.lastCandledVolume + remove.lastCandledVolume,
    });
    await ctx.db.delete(remove._id);
    return { repaired: true, convertedPositions };
  },
});
