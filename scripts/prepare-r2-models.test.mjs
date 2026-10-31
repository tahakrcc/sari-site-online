import test from 'node:test';
import assert from 'node:assert/strict';
import { buildR2Manifest } from './prepare-r2-models.mjs';
const id = 'kg2cfxw33vaw9mmbsfxt1vqnb18eqmap';
const models = [{ slug: 'car', storageId: id }];
const files = [{ _id: id, size: 1024, sha256: Buffer.alloc(32, 1).toString('base64') }];
test('prepares immutable keys, integrity and an explicit pilot allowlist', () => {
  const result = buildR2Manifest(models, files, ['car', 'car']);
  assert.equal(result.files.length, 1);
  assert.equal(result.storageIds, id);
  assert.equal(result.files[0].key, `models/${id}.glb`);
  assert.equal(result.files[0].sha256, '01'.repeat(32));
});
test('rejects missing, ambiguous or unverified assets and oversized pilots', () => {
  assert.throws(() => buildR2Manifest(models, [], ['car']));
  assert.throws(() => buildR2Manifest([...models, ...models], files, ['car']));
  assert.throws(() => buildR2Manifest(models, [{ ...files[0], sha256: '' }], ['car']));
  assert.throws(() => buildR2Manifest(models, files, []));
  assert.throws(() => buildR2Manifest(models, files, Array(11).fill('car')));
});
