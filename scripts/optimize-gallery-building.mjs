// Review candidate only. A larger local cap is not an upload/deployment policy change.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { optimizeModel } from './optimize-large-models.mjs';
const source = resolve(process.argv[2] ?? 'models-dist/gallery-building/v1');
const output = resolve(process.argv[3] ?? 'models-dist/gallery-building/review-2048');
assert.notEqual(source, output);
const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
await mkdir(output, { recursive: true });
const results = [];
for (const asset of manifest.assets) {
  assert(/^(ground|upper|roof)$/.test(asset.id));
  assert(!asset.file.includes('/') && asset.file.endsWith('.glb'));
  results.push({ ...await optimizeModel(join(source, asset.file), join(output, `${asset.id}.glb`), 2048, 32 * 1024 * 1024), id: asset.id });
}
await writeFile(join(output, 'report.json'), JSON.stringify(results, null, 2), { flag: 'wx' });
console.log(results.map(({id, optimizedBytes}) => ({id, optimizedBytes})));
