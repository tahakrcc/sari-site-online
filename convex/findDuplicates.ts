import { query } from './_generated/server';
export const run = query({
  args: {},
  handler: async (ctx) => {
    const v = await ctx.db.query('vehicles').collect();
    const ids = v.map(x => x.gameId);
    const duplicates = ids.filter((item, index) => ids.indexOf(item) !== index);
    return [...new Set(duplicates)];
  }
});
