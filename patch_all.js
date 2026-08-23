const fs = require('fs');
const execSync = require('child_process').execSync;

const files = execSync('grep -rl "status: .closed." convex/').toString().trim().split('\n').filter(f => f.endsWith('.ts'));

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8');
  let original = content;

  if (content.includes("await ctx.db.patch(request._id")) {
      // ignore buyRequests
  }
  
  if (file.includes("listings.ts") || file.includes("adminPanel.ts") || file.includes("trade.ts") || file.includes("vehicles.ts") || file.includes("players.ts") || file.includes("admin.ts") || file.includes("buyRequests.ts")) {
    
    // We need to inject the import if not present
    if (content.includes('status: \'closed\'') || content.includes("status: 'sold'")) {
        if (!content.includes('setListingStatus')) {
            // Find a good place to put import, e.g., after the first import
            content = content.replace(/import {/, "import { setListingStatus } from './lib/aggregations';\nimport {");
        }
        
        // This regex is very brittle.
        // It's safer to just do manual replaces for the known files.
    }
  }
}
