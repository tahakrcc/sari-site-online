// Local candidates only. Never overwrite the source or upload to storage.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

export const slugs = ['chevrol-corvet-c7', 'bmv-320i'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function structure(document) {
  const { json } = await io().writeJSON(document);
  // Compare all scene/material/binding properties apart from image encoding and packing.
  for (const key of ['asset', 'buffers', 'bufferViews', 'images', 'extensionsUsed', 'extensionsRequired']) delete json[key];
  for (const accessor of json.accessors ?? []) {
    delete accessor.bufferView;
    delete accessor.byteOffset;
  }
  for (const texture of json.textures ?? []) {
    if (texture.extensions?.EXT_texture_webp) {
      texture.source = texture.extensions.EXT_texture_webp.source;
      delete texture.extensions.EXT_texture_webp;
      if (!Object.keys(texture.extensions).length) delete texture.extensions;
    }
  }
  return json;
}

export async function optimizeModel(source, destination, size = 2048, maxBytes = 12 * 1024 * 1024) {
  assert(Number.isSafeInteger(maxBytes) && maxBytes > 0, 'Invalid candidate byte limit');
  assert([1024, 2048].includes(size), 'Supported texture limits: 1024 or 2048');
  assert.notEqual(resolve(source), resolve(destination), 'Source must not be overwritten');
  const original = await readFile(source);
  const document = await io().readBinary(original);
  const before = await structure(document);
  const geometry = document.getRoot().listAccessors().map(a => hash(Buffer.from(a.getArray().buffer, a.getArray().byteOffset, a.getArray().byteLength)));
  const textures = document.getRoot().listTextures().map(t => Buffer.from(t.getImage()));
  // Lossless WebP avoids changing metallic/roughness channel values after resizing.
  // No mesh simplification, Draco, or meshopt decoder is introduced.
  await document.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], lossless: true }));
  const output = Buffer.from(await io().writeBinary(document));
  assert(output.length < original.length, 'Candidate must be smaller');
  assert(output.length <= maxBytes, 'Candidate exceeds upload size limit');
  const verified = await io().readBinary(output);
  assert.deepEqual(await structure(verified), before, 'Scene/material/bindings changed');
  assert.deepEqual(verified.getRoot().listAccessors().map(a => hash(Buffer.from(a.getArray().buffer, a.getArray().byteOffset, a.getArray().byteLength))), geometry, 'Geometry changed');
  const imageChecks = [];
  for (const [index, texture] of verified.getRoot().listTextures().entries()) {
    const old = await sharp(textures[index]).metadata();
    const bytes = texture.getImage();
    const meta = await sharp(bytes).metadata();
    assert(meta.width <= size && meta.height <= size);
    const reference = await sharp(textures[index]).resize(meta.width, meta.height, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer();
    const decoded = await sharp(bytes).ensureAlpha().raw().toBuffer();
    assert.equal(decoded.length, reference.length);
    // RGB under fully transparent pixels has no visible contribution.
    for (let p = 0; p < decoded.length; p += 4) {
      assert.equal(decoded[p + 3], reference[p + 3], 'Alpha changed');
      if (reference[p + 3] !== 0) for (let c = 0; c < 3; c++) assert.equal(decoded[p + c], reference[p + c], 'Lossless texture mismatch');
    }
    imageChecks.push({ name: texture.getName(), before: [old.width, old.height], after: [meta.width, meta.height], bytes: bytes.length, resizedPixelsLossless: true });
  }
  assert.equal(hash(await readFile(source)), hash(original), 'Source changed during optimization');
  // Exclusive creation also protects an existing candidate (and symlink targets).
  await writeFile(destination, output, { flag: 'wx' });
  return { source, destination, textureLimit: size, originalBytes: original.length, optimizedBytes: output.length, reductionPercent: Number((100 * (1 - output.length / original.length)).toFixed(2)), originalSha256: hash(original), optimizedSha256: hash(output), geometryUnchanged: true, sceneMaterialsUnchanged: true, textures: imageChecks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = resolve(process.argv[2] ?? 'artifacts/model-optimization-2026-10-10');
  await mkdir(out, { recursive: true });
  const results = [];
  for (const slug of slugs) for (const size of [2048, 1024]) {
    const result = await optimizeModel(resolve(`models-dist/${slug}.glb`), resolve(out, `${slug}-${size}.glb`), size);
    results.push(result);
    console.log(`${slug} ${size}: ${result.originalBytes} → ${result.optimizedBytes} (-${result.reductionPercent}%)`);
  }
  await writeFile(resolve(out, 'report.json'), JSON.stringify({ localOnly: true, results }, null, 2), { flag: 'wx' });
}
