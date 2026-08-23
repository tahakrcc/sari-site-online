const fs = require('fs');
let code = fs.readFileSync('convex/listings.ts', 'utf8');

if (!code.includes('incrementMarketCount')) {
  // Add import
  code = code.replace("import { filterCondition }", "import { incrementMarketCount } from './lib/aggregations';\nimport { filterCondition }");

  // In createListing (around line 567)
  // await ctx.db.insert('listings', {
  code = code.replace(/await ctx\.db\.insert\('listings', {/g, "await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1);\n    await ctx.db.insert('listings', {");

  // In cancelListing
  // const listing = await requireListing(ctx, args.listingGameId);
  // ...
  // await ctx.db.patch(listing._id, { status: 'closed' });
  code = code.replace(/await ctx\.db\.patch\(listing\._id, { status: 'closed' }\);/g, "await incrementMarketCount(ctx, listing.brand, listing.model, -1);\n    await ctx.db.patch(listing._id, { status: 'closed' });");

  // In buyListing
  // const listing = await requireListing(ctx, args.listingGameId);
  // ...
  // await ctx.db.patch(listing._id, { status: 'sold' });
  // Wait, I need to check how buyListing modifies the listing status. Let me view listings.ts instead.
}
fs.writeFileSync('convex/listings.ts', code);
