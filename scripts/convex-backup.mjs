import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const args = new Map(process.argv.slice(2).map((arg) => { const [key, ...rest] = arg.split('='); return [key, rest.join('=') || '1']; }));
const deployment = args.get('--deployment');
const dryRun = args.has('--dry-run');
if (!deployment || !/^[a-z0-9][a-z0-9_-]{2,80}$/i.test(deployment)) throw new Error('--deployment=<exact-name> zorunludur.');
const looksProduction = /(^|[-_])prod(uction)?($|[-_])/i.test(deployment);
if (looksProduction && args.get('--confirm-production-source') !== deployment) throw new Error('Production kaynağı için --confirm-production-source=<exact-name> zorunludur.');

const stamp = new Date().toISOString().replaceAll(':', '-');
const directory = resolve('backup-artifacts');
const archive = resolve(directory, `${deployment}-${stamp}.zip`);
console.log(`[backup] source=${deployment} includeFileStorage=true output=${archive}`);
if (dryRun) process.exit(0);
mkdirSync(directory, { recursive: true });
const result = spawnSync('npx', ['convex', 'export', '--deployment', deployment, '--include-file-storage', '--path', archive], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
const sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
writeFileSync(`${archive}.manifest.json`, `${JSON.stringify({ version: 1, deployment, createdAt: new Date().toISOString(), archive: archive.split('/').at(-1), sha256, includesFileStorage: true }, null, 2)}\n`, { mode: 0o600 });
console.log(`[backup] sha256=${sha256}`);
