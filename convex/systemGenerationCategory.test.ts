/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, it } from 'vitest';
import schema from './schema';
import { createSystemListingFromModel } from './lib/systemGeneration';

const modules = import.meta.glob('./**/*.ts');

it('keeps non-car category labels on generated system listings', async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    for (const [brand, category, label] of [
      ['Benetto', 'marine', 'Deniz Araçları'],
      ['Dukati', 'motorcycle', 'Motosiklet'],
      ['Klab Kar', 'commercial', 'Ticari Araçlar'],
    ]) {
      const id = await ctx.db.insert('vehicleCatalog', {
        brand, model: 'Test', model3d: `test-${category}`, category,
        bodyType: 'Test', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
        baseMarketValue: 1_000_000, createdAt: Date.now(),
      });
      const model = await ctx.db.get(id);
      const result = await createSystemListingFromModel(ctx, model!, Date.now());
      const listing = await ctx.db.query('listings')
        .withIndex('by_gameId', (q) => q.eq('gameId', result.listingGameId)).unique();
      expect(listing).toMatchObject({ brand, category, categoryLabel: label, status: 'active' });
    }
  });
});
