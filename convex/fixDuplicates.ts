import { internalMutation } from './_generated/server';

export const run = internalMutation({
  args: {},
  handler: async (ctx) => {
    const vehicles = await ctx.db.query('vehicles').collect();
    const gameIdCounts = new Map<string, typeof vehicles>();
    
    for (const v of vehicles) {
      if (!gameIdCounts.has(v.gameId)) gameIdCounts.set(v.gameId, []);
      gameIdCounts.get(v.gameId)!.push(v);
    }
    
    let fixed = 0;
    for (const [gameId, duplicates] of gameIdCounts.entries()) {
      if (duplicates.length > 1) {
        // We have duplicates!
        // Let's modify all except the first one (or modify the 'system' ones so players keep the original)
        for (let i = 1; i < duplicates.length; i++) {
          const dup = duplicates[i];
          const newGameId = `${gameId}-DUP-${i}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
          await ctx.db.patch(dup._id, { gameId: newGameId });
          fixed++;
          
          // Also update listings if they point to this duplicate
          const listings = await ctx.db.query('listings').collect();
          for (const l of listings) {
            if (l.vehicleGameId === dup.gameId && l.sellerType === dup.ownerType && l.sellerId === dup.ownerId) {
                await ctx.db.patch(l._id, { vehicleGameId: newGameId });
            }
          }
        }
      }
    }
    return `Fixed ${fixed} duplicate vehicles.`;
  }
});
