import { internalMutation } from './_generated/server';

const marketData: Record<string, Record<string, number>> = require('../market_data.json');

export const update = internalMutation({
  args: {},
  handler: async (ctx) => {
    const catalog = await ctx.db.query('vehicleCatalog').collect();
    let updated = 0;

    for (const car of catalog) {
      const key = `${car.brand} ${car.model}`;
      if (marketData[key]) {
        // Build yearsData array
        const yearsData = [];
        for (const [yearStr, marketValue] of Object.entries(marketData[key])) {
          yearsData.push({ year: parseInt(yearStr, 10), marketValue });
        }
        
        await ctx.db.patch(car._id, { yearsData });
        updated++;
      }
    }
    return updated;
  }
});
