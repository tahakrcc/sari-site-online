import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const args = new Map(process.argv.slice(2).map((arg) => { const [key, ...rest] = arg.split('='); return [key, rest.join('=') || '1']; }));
const deployment = args.get('--deployment');
const archive = args.get('--archive');
const manifestPath = args.get('--manifest');
const targetClass = args.get('--target-class');
const dryRun = args.has('--dry-run');
if (!deployment || !archive || !manifestPath) throw new Error('--deployment, --archive ve --manifest zorunludur.');
if (args.has('--prod')) throw new Error('--prod yasaktır; hedef her zaman tam deployment adıyla verilmelidir.');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.sha256 !== createHash('sha256').update(readFileSync(archive)).digest('hex')) throw new Error('Snapshot checksum manifest ile eşleşmiyor.');
if (targetClass === 'non-production') {
  if (args.get('--confirm-non-production') !== deployment) throw new Error('Non-production restore için tam hedef onayı zorunludur.');
} else if (targetClass === 'production') {
  const cliAck = args.get('--confirm-production-replace') === deployment;
  const envAck = process.env.PRODUCTION_RESTORE_ACK === `REPLACE:${deployment}`;
  if (!cliAck || !envAck) throw new Error('Production replace iki bağımsız tam hedef onayı olmadan reddedildi.');
} else throw new Error('--target-class=non-production|production zorunludur.');
console.log(`[restore] target=${deployment} class=${targetClass} archive=${archive} replace=true`);
if (dryRun) process.exit(0);
const result = spawnSync('npx', ['convex', 'import', archive, '--deployment', deployment, '--replace', '--yes'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
