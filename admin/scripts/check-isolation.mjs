import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = fileURLToPath(new URL('../', import.meta.url));
const forbidden = /\b(?:VITE_CONVEX_URL|EXPO_PUBLIC_CONVEX_URL|VITE_AUTH_VERIFICATION_URL|CONVEX_DEPLOY_KEY|ConvexReactClient)\b|\.convex\.(?:cloud|site)\b|sariaraba\.com\.tr|yonetim-[a-f0-9]{20,}/i;
function inspect(dir) {
  for (const item of readdirSync(join(base, dir), { withFileTypes: true })) {
    const name = join(dir, item.name);
    if (['node_modules', '.git', 'coverage'].includes(item.name) || name === 'scripts/check-isolation.mjs') continue;
    if (item.isSymbolicLink() || /^(?:\.env(?:\..*)?|credentials.*\.json)$|\.(?:p8|pem|key)$/i.test(item.name)) {
      throw new Error('Ödev klasöründe beklenmeyen dosya veya bağlantı: ' + name);
    }
    if (item.isDirectory()) inspect(name);
    else if (/\.(?:[cm]?[jt]sx?|html|css|json)$/.test(name) && forbidden.test(readFileSync(join(base, name), 'utf8'))) {
      throw new Error('Canlı bağlantı işareti bulundu: ' + name);
    }
  }
}
inspect('');
console.log('Ödev ortamı kontrol edildi.');
