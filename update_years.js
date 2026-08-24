const fs = require('fs');

const marketData = JSON.parse(fs.readFileSync('./market_data.json', 'utf8'));

const code = `
import { internalMutation } from './_generated/server';

const marketData = ${JSON.stringify(marketData, null, 2)};

export const updateCatalogYears = internalMutation({
  args: {},
  handler: async (ctx) => {
    const catalog = await ctx.db.query('vehicleCatalog').collect();
    let updated = 0;

    for (const car of catalog) {
      const key = \`\${car.brand} \${car.model}\`;
      if (marketData[key]) {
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
`;

let content = fs.readFileSync('convex/admin.ts', 'utf8');
content = content.replace(/export const updateCatalogBasePrices =[\s\S]*?}\);/m, code.trim());
fs.writeFileSync('convex/admin.ts', content);
