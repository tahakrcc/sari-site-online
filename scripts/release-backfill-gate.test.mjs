import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

import {
  PRODUCTION_CONVEX_SITE_URL,
  PRODUCTION_CONVEX_URL,
  assertProductionBackfillTarget,
  productionTargetFindings,
  requiresProductionCheck,
  verifyProductionBackfills,
} from './release-backfill-gate.mjs';

const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
const ready = {
  deploymentUrl: PRODUCTION_CONVEX_URL,
  listingSearchReadyAt: 1,
  vehicleSearchReadyAt: 5,
  directorySearchReadyAt: 2,
  gallerySearchReadyAt: 2,
  directoryCountReadyAt: 3,
  refundedPromotionsReadyAt: 4,
  marketBrandAggregationsReadyAt: 5,
  sellerBrandStatsReadyAt: 6,
  allReady: true,
};

test('production backend profiles, including inherited variants, must pass the gate', () => {
  for (const profile of ['production', 'production-local', 'local-apk']) {
    assert.equal(requiresProductionCheck(eas, profile, undefined, undefined), true);
    assert.deepEqual(productionTargetFindings(eas, profile, {}), []);
  }
  assert.equal(requiresProductionCheck(eas, 'preview', undefined, undefined), false);
  assert.equal(requiresProductionCheck(eas, 'missing-profile', undefined, undefined), true);
  assert.equal(requiresProductionCheck(eas, undefined, undefined, PRODUCTION_CONVEX_URL), true);
  assert.equal(requiresProductionCheck(eas, undefined, undefined, undefined, PRODUCTION_CONVEX_SITE_URL), true);
  assert.equal(requiresProductionCheck(eas, undefined, undefined, 'https://dev-example.convex.cloud'), false);
});

test('production backfill runner must reject a different deployment before starting jobs', () => {
  assert.doesNotThrow(() => assertProductionBackfillTarget({ deploymentUrl: PRODUCTION_CONVEX_URL }));
  assert.throws(() => assertProductionBackfillTarget({ deploymentUrl: 'https://dev-example.convex.cloud' }), /beklenen production/);
  assert.throws(() => assertProductionBackfillTarget({}), /beklenen production/);
});

test('readiness script does not skip an unprofiled build pointed at production', () => {
  for (const targetEnv of [
    { EXPO_PUBLIC_CONVEX_URL: PRODUCTION_CONVEX_URL, EXPO_PUBLIC_CONVEX_SITE_URL: '' },
    { EXPO_PUBLIC_CONVEX_URL: '', EXPO_PUBLIC_CONVEX_SITE_URL: PRODUCTION_CONVEX_SITE_URL },
  ]) {
    const result = spawnSync(process.execPath, [new URL('./check-release-readiness.mjs', import.meta.url).pathname], {
      encoding: 'utf8',
      env: { ...process.env, EAS_BUILD_PROFILE: '', RELEASE_CHECK: '', APPLE_APP_ID: '', ...targetEnv },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Production build blocked/);
    assert.doesNotMatch(result.stdout, /skipped outside the production profile/);
  }
});

test('production artifact build checks target without requiring post-build release evidence', () => {
  const script = new URL('./check-release-readiness.mjs', import.meta.url).pathname;
  const env = {
    ...process.env,
    EAS_BUILD_PROFILE: 'production',
    RELEASE_BUILD_CHECK: '1',
    RELEASE_CHECK: '',
    APPLE_APP_ID: '',
    REAL_DEVICE_SMOKE_E2E_VERIFIED: '',
  };
  const build = spawnSync(process.execPath, [script], { encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  assert.match(build.stdout, /store release is not approved yet/);

  const release = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: { ...env, RELEASE_CHECK: '1' },
  });
  assert.equal(release.status, 1);
  assert.match(release.stderr, /REAL_DEVICE_SMOKE_E2E_VERIFIED/);
});

test('production URL is pinned independently of build config and runtime environment', () => {
  assert.deepEqual(productionTargetFindings(eas, 'production', {
    EXPO_PUBLIC_CONVEX_URL: PRODUCTION_CONVEX_URL,
    EXPO_PUBLIC_CONVEX_SITE_URL: PRODUCTION_CONVEX_SITE_URL,
  }), []);
  assert.match(productionTargetFindings(eas, 'production', {
    EXPO_PUBLIC_CONVEX_URL: 'https://dev-example.convex.cloud',
  }).join(' '), /build ortamı production Convex URL/);
  const wrongConfig = structuredClone(eas);
  wrongConfig.build.production.env.EXPO_PUBLIC_CONVEX_URL = 'https://dev-example.convex.cloud';
  assert.match(productionTargetFindings(wrongConfig, 'production', {}).join(' '), /eas.json: production Convex URL/);
});

test('read-only query accepts all required markers from the pinned deployment', async () => {
  let seen;
  const value = await verifyProductionBackfills(async (url, options) => {
    seen = { url, options };
    return { ok: true, status: 200, json: async () => ({ status: 'success', value: ready }) };
  });
  assert.equal(value, ready);
  assert.equal(seen.url, `${PRODUCTION_CONVEX_URL}/api/query`);
  assert.equal(seen.options.method, 'POST');
  assert.equal(seen.options.redirect, 'error');
  assert.deepEqual(JSON.parse(seen.options.body), {
    path: 'migrations/releaseBackfillStatus:status', args: {}, format: 'json',
  });
});

test('readiness fails closed on missing markers, wrong deployment, HTTP errors, and network failures', async () => {
  const response = (value) => async () => ({ ok: true, status: 200, json: async () => ({ status: 'success', value }) });
  await assert.rejects(verifyProductionBackfills(response({ ...ready, directoryCountReadyAt: undefined })), /tamamlanmamış/);
  await assert.rejects(verifyProductionBackfills(response({ ...ready, vehicleSearchReadyAt: undefined })), /tamamlanmamış/);
  await assert.rejects(verifyProductionBackfills(response({ ...ready, deploymentUrl: 'https://dev-example.convex.cloud' })), /deployment/);
  await assert.rejects(verifyProductionBackfills(async () => ({ ok: false, status: 503 })), /HTTP 503/);
  await assert.rejects(verifyProductionBackfills(async () => { throw new Error('network down'); }), /network down/);
});

test('backfill runner rejects an ambiguous verify-only plus rerun invocation before network access', () => {
  const result = spawnSync(process.execPath, [new URL('./run-release-backfills.mjs', import.meta.url).pathname,
    '--prod', '--verify-only', '--rerun'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Kullanım/);
});

test('backfill runner stops before mutations when --prod resolves to another deployment', () => {
  const directory = mkdtempSync(join(tmpdir(), 'release-backfill-target-'));
  const executable = join(directory, 'npx');
  const calls = join(directory, 'calls.log');
  try {
    writeFileSync(executable, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_RUN_LOG"\nprintf "%s\\n" \'{"deploymentUrl":"https://wrong.convex.cloud","allReady":true}\'\n');
    chmodSync(executable, 0o755);
    const result = spawnSync(process.execPath, [new URL('./run-release-backfills.mjs', import.meta.url).pathname, '--prod'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${directory}${delimiter}${process.env.PATH ?? ''}`, TEST_RUN_LOG: calls },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /beklenen production Convex deployment değil/);
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n').map((call) => call.includes('releaseBackfillStatus:status')), [true]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
