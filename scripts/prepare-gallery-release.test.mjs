import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { prepareGalleryRelease, verifyGalleryRelease } from './prepare-gallery-release.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
test('prepares a versioned release only after all checksums and dependencies pass', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'gallery-release-'));
  try {
    const bytes = Buffer.from('{"asset":{"version":"2.0"}}');
    await writeFile(path.join(root, 'ground.gltf'), bytes);
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify({ assets: [{ id: 'ground', file: 'ground.gltf', bytes: bytes.length, sha256: hash(bytes) }], resources: {} }));
    const plan = await prepareGalleryRelease(root, path.join(root, 'release'));
    assert.equal(plan.files.length, 2); assert.match(plan.prefix, /^gallery-building\/v2-[a-f0-9]{16}$/);
    await access(path.join(root, 'release', plan.prefix, 'ground.gltf'));
    await writeFile(path.join(root, 'ground.gltf'), 'broken');
    await assert.rejects(prepareGalleryRelease(root, path.join(root, 'invalid')), /Checksum/);
    await assert.rejects(access(path.join(root, 'invalid')));
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('remote verification rejects missing and wrong bytes, accepts exact content', async () => {
  const data = Buffer.from('good');
  const plan = { baseUrl: 'https://models.test/v2/', files: [{ file: 'x.bin', key: 'v2/x.bin', bytes: data.length, sha256: hash(data) }] };
  await assert.rejects(verifyGalleryRelease(plan, async () => new Response('', { status: 404 })), /HTTP 404/);
  await assert.rejects(verifyGalleryRelease(plan, async () => new Response('evil')), /checksum/);
  assert.equal((await verifyGalleryRelease(plan, async () => new Response(data))).length, 1);
});
