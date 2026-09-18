import { cpSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const adminPath = 'yonetim-bc6bd7e354f884c29b8514f9e8383fc6fd93';
const convexUrl = process.env.VITE_CONVEX_URL?.trim();
if (!convexUrl) throw new Error('VITE_CONVEX_URL zorunlu.');

const result = spawnSync('npm', ['run', 'build'], {
  cwd: join(root, 'admin'),
  env: { ...process.env, VITE_CONVEX_URL: convexUrl },
  stdio: 'inherit',
});
if (result.status !== 0) process.exit(result.status ?? 1);

const source = join(root, 'admin', 'dist');
if (!existsSync(join(source, 'index.html'))) throw new Error('Admin çıktısı oluşturulamadı.');
rmSync(join(root, 'site', 'admin'), { recursive: true, force: true });
const destination = join(root, 'site', adminPath);
rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });
console.log(`Admin paneli site/${adminPath} altına hazırlandı.`);
