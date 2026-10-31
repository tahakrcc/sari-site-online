// Offline manifest only: no upload, credentials, DNS or deployment changes.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function buildR2Manifest(models, storage, slugs) {
  assert(slugs.length > 0 && slugs.length <= 10, 'Select 1–10 pilot model slugs');
  const files = new Map(storage.map(file => [file._id, file]));
  const selected = new Map();
  for (const slug of new Set(slugs)) {
    const matches = models.filter(model => model.slug === slug);
    assert.equal(matches.length, 1, `Expected one model: ${slug}`);
    const model = matches[0];
    assert(/^[a-z0-9]{16,64}$/.test(model.storageId), 'Invalid storage ID');
    const file = files.get(model.storageId);
    assert(file && Number.isSafeInteger(file.size) && file.size >= 12 && file.size <= 80 * 1024 * 1024, `Missing/invalid storage: ${slug}`);
    const digest = Buffer.from(file.sha256 ?? '', 'base64');
    assert.equal(digest.length, 32, 'Missing SHA-256');
    selected.set(model.storageId, {
      slug, storageId: model.storageId, key: `models/${model.storageId}.glb`,
      size: file.size, sha256: digest.toString('hex'),
      contentType: 'model/gltf-binary', cacheControl: 'public, max-age=31536000, immutable',
    });
  }
  return { version: 1, files: [...selected.values()], storageIds: [...selected.keys()].join(',') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [modelsFile, storageFile, slugs, out] = process.argv.slice(2);
  assert(modelsFile && storageFile && slugs && out, 'Usage: node scripts/prepare-r2-models.mjs models.json storage.json slug1,slug2 output.json');
  const manifest = buildR2Manifest(JSON.parse(await readFile(modelsFile, 'utf8')), JSON.parse(await readFile(storageFile, 'utf8')), slugs.split(','));
  await writeFile(out, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(`Prepared ${manifest.files.length} objects. Nothing uploaded or enabled.`);
}
