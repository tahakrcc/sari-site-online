const fs = require('fs');

function patchFile(filename, replacements, needsImport = true) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');
    let original = content;

    for (const [search, replace] of replacements) {
        content = content.replace(search, replace);
    }
    
    if (content !== original) {
        if (needsImport && !content.includes('setListingStatus')) {
            content = "import { setListingStatus } from './lib/aggregations';\n" + content;
            content = content.replace("import { setListingStatus } from './lib/aggregations';\nimport { setListingStatus }", "import { setListingStatus }");
        }
        fs.writeFileSync(filename, content);
        console.log('Patched', filename);
    }
}

// 1. listings.ts
patchFile('convex/listings.ts', [
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'closed' \}\);/g, "await setListingStatus(ctx, listing._id, 'closed');"],
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'sold' \}\);/g, "await setListingStatus(ctx, listing._id, 'sold');"]
]);

// 2. adminPanel.ts
patchFile('convex/adminPanel.ts', [
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'closed' \}\);/g, "await setListingStatus(ctx, listing._id, 'closed');"]
]);

// 3. lib/trade.ts
patchFile('convex/lib/trade.ts', [
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'closed' \}\);/g, "await setListingStatus(ctx, listing._id, 'closed');"],
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'sold' \}\);/g, "await setListingStatus(ctx, listing._id, 'sold');"]
], false);
let tradeContent = fs.readFileSync('convex/lib/trade.ts', 'utf8');
if (tradeContent.includes('setListingStatus') && !tradeContent.includes('import { setListingStatus }')) {
    tradeContent = "import { setListingStatus } from './aggregations';\n" + tradeContent;
    fs.writeFileSync('convex/lib/trade.ts', tradeContent);
}

// 4. admin.ts
patchFile('convex/admin.ts', [
    [/await ctx\.db\.patch\(l\._id, \{ status: 'closed' \}\);/g, "await setListingStatus(ctx, l._id, 'closed');"]
]);

// 5. players.ts
patchFile('convex/players.ts', [
    [/await ctx\.db\.patch\(doc\._id, \{ sellerId: tombstone, sellerName: deletedName, status: 'closed', description: undefined, sellerDeclaration: undefined, mediaStorageIds: undefined, mediaCount: 0 \}\);/g, "await setListingStatus(ctx, doc._id, 'closed');\n        await ctx.db.patch(doc._id, { sellerId: tombstone, sellerName: deletedName, description: undefined, sellerDeclaration: undefined, mediaStorageIds: undefined, mediaCount: 0 });"]
]);

// 6. vehicles.ts
patchFile('convex/vehicles.ts', [
    [/await ctx\.db\.patch\(listing\._id, \{ status: 'closed' \}\);/g, "await setListingStatus(ctx, listing._id, 'closed');"]
]);

