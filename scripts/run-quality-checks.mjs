import { spawnSync } from 'node:child_process';
import { root } from './test-inventory.mjs';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const checks = [
  ['Build packaging', ['run', 'check:packaging']],
  ['Test discovery', ['run', 'check:test-discovery']],
  ['TypeScript', ['run', 'typecheck']],
  ['Vitest', ['run', 'test:once']],
  ['Node tests (security patches, release gate and tooling)', ['run', 'test:node']],
  ['Expo dependencies', ['exec', '--', 'expo', 'install', '--check']],
  ['Expo Doctor', ['run', 'doctor']],
  ['Admin build', ['run', 'check:admin']],
  ['Scale regressions', ['run', 'check:scale']],
  ['Backup guards', ['run', 'check:backup-guards']],
];
const failed = [];
// Complete independent checks even when a known regression is still red.
// Never mask failures: the final exit code remains nonzero.
for (const [label, args] of checks) {
  console.log(`\n[quality] ${label}`);
  const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    failed.push(label);
    if (result.error) console.error(result.error.message);
  }
}
console.log(failed.length ? `\nFailed checks: ${failed.join(', ')}` : '\nAll quality checks passed.');
process.exitCode = failed.length ? 1 : 0;
