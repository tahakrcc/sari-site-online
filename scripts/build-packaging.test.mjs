import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packagingFindings } from './check-build-packaging.mjs';

const rules = readFileSync(new URL('../.easignore', import.meta.url), 'utf8');
test('build archive includes runtime/patch hooks and excludes secrets and raw artifacts', () => {
  assert.deepEqual(packagingFindings(rules), []);
});
test('detects accidentally reintroduced raw videos', () => {
  assert.ok(packagingFindings(rules.replace('/artifacts/', '')).some(item => item.includes('gameplay.mov')));
});
test('detects a rule excluding the mobile admin route', () => {
  assert.ok(packagingFindings(`${rules}\n/app/admin/`).some(item => item.includes('app/admin/access.tsx')));
});
test('detects a missing dependency patch in the archive', () => {
  assert.ok(packagingFindings(`${rules}\n/patches/`).some(item => item.includes('security-dependencies.json')));
});
