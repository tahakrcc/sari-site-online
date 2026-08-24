import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory = mkdtempSync(join(tmpdir(), 'sari-araba-backup-guard-'));
try {
  const archive = join(directory, 'snapshot.zip');
  const manifest = join(directory, 'snapshot.manifest.json');
  writeFileSync(archive, 'test-only');
  writeFileSync(manifest, JSON.stringify({ sha256: createHash('sha256').update('test-only').digest('hex') }));
  const run = (args, env = {}) => spawnSync(process.execPath, ['scripts/convex-restore.mjs', ...args, '--dry-run'], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, ...env } });
  const common = [`--archive=${archive}`, `--manifest=${manifest}`];
  if (run(['--deployment=preview-drill', '--target-class=non-production', ...common]).status === 0) throw new Error('Eksik non-production onayı reddedilmedi.');
  if (run(['--deployment=preview-drill', '--target-class=non-production', '--confirm-non-production=preview-drill', ...common]).status !== 0) throw new Error('Doğru non-production dry-run reddedildi.');
  if (run(['--deployment=production-main', '--target-class=production', '--confirm-production-replace=production-main', ...common]).status === 0) throw new Error('Eksik ikinci production onayı reddedilmedi.');
  if (run(['--deployment=production-main', '--target-class=production', '--confirm-production-replace=production-main', ...common], { PRODUCTION_RESTORE_ACK: 'REPLACE:production-main' }).status !== 0) throw new Error('Çift onaylı production dry-run reddedildi.');
  const backupGuard = spawnSync(process.execPath, ['scripts/convex-backup.mjs', '--deployment=production-main', '--dry-run'], { cwd: process.cwd() });
  if (backupGuard.status === 0) throw new Error('Production source tam onay olmadan kabul edildi.');
  console.log('Backup/restore guard dry-runs passed.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
