import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, testInventory } from './test-inventory.mjs';

function checkDiscovery() {
  return spawnSync(process.execPath, ['scripts/check-test-discovery.mjs'], {
    cwd: root, encoding: 'utf8',
  });
}

test('current inventory, including store tests, is covered by configured runners', () => {
  assert.ok(testInventory().includes('store/listings.test.ts'));
  const result = checkDiscovery();
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('an untracked test outside the configured include fails discovery', () => {
  const directory = mkdtempSync(resolve(root, 'test-discovery-probe-'));
  try {
    writeFileSync(resolve(directory, 'uncovered.test.ts'), '// Discovery-only fixture.\n');
    const result = checkDiscovery();
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.match(result.stderr, /uncovered\.test\.ts/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
