// External glTF resources: shared content-addressed textures and bounded buffers.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const digest = b => createHash('sha256').update(b).digest('hex');
export async function splitGalleryAssets(source, output, limit = 8 * 1024 * 1024) {
  assert(Number.isSafeInteger(limit) && limit >= 4);
  assert.notEqual(resolve(source), resolve(output));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  await mkdir(join(output, 'resources'), { recursive: true });
  const manifest = { version: 2, status: 'local-review', maxResourceBytes: limit, assets: [], resources: {} };
  async function resource(bytes, extension) {
    assert(bytes.length <= limit, `Resource exceeds limit: ${bytes.length}`);
    const sha256 = digest(bytes), uri = `resources/${sha256}.${extension}`;
    await writeFile(join(output, uri), bytes);
    manifest.resources[uri] = { bytes: bytes.length, sha256 };
    return uri;
  }
  for (const id of ['ground', 'upper', 'roof']) {
    const original = await readFile(join(source, id + '.glb'));
    const document = await io.readBinary(original);
    const data = await io.writeJSON(document);
    const json = data.json;
    // Images are already external; preserve encoded pixels exactly across both storeys.
    for (const image of json.images ?? []) {
      assert(image.uri && data.resources[image.uri]);
      image.uri = await resource(data.resources[image.uri], image.mimeType === 'image/webp' ? 'webp' : image.mimeType === 'image/jpeg' ? 'jpg' : 'png');
    }
    const buffers = [];
    let current = [], size = 0;
    const flush = async () => {
      if (!size) return;
      const bytes = Buffer.alloc(size);
      for (const chunk of current) bytes.set(chunk.bytes, chunk.offset);
      buffers.push({ uri: await resource(bytes, 'bin'), byteLength: size });
      current = []; size = 0;
    };
    for (const view of json.bufferViews ?? []) {
      const sourceBuffer = json.buffers[view.buffer];
      const bytes = data.resources[sourceBuffer.uri].slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
      assert(bytes.length <= limit, `A single buffer view is too large: ${id}`);
      let offset = Math.ceil(size / 4) * 4;
      if (offset + bytes.length > limit) { await flush(); offset = 0; }
      view.buffer = buffers.length; view.byteOffset = offset;
      current.push({ bytes, offset }); size = offset + bytes.length;
    }
    await flush();
    json.buffers = buffers;
    const encoded = Buffer.from(JSON.stringify(json));
    assert(encoded.length <= limit);
    const file = `${id}-${digest(encoded).slice(0,16)}.gltf`;
    await writeFile(join(output, file), encoded);
    const roundtrip = await io.read(join(output, file));
    const arrays = doc => doc.getRoot().listAccessors().map(a => digest(Buffer.from(a.getArray().buffer, a.getArray().byteOffset, a.getArray().byteLength)));
    assert.deepEqual(arrays(roundtrip), arrays(document), 'Geometry changed');
    assert.deepEqual(roundtrip.getRoot().listTextures().map(t => digest(t.getImage())), document.getRoot().listTextures().map(t => digest(t.getImage())), 'Textures changed');
    assert.equal(digest(await readFile(join(source,id+'.glb'))),digest(original));
    manifest.assets.push({ id, file, bytes: encoded.length, sha256: digest(encoded), sourceSha256: digest(original), geometryAndTexturesUnchanged: true });
  }
  manifest.uniqueResourceBytes = Object.values(manifest.resources).reduce((sum, r) => sum + r.bytes, 0);
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const m = await splitGalleryAssets(resolve(process.argv[2] ?? 'models-dist/gallery-building/review-2048'),resolve(process.argv[3] ?? 'models-dist/gallery-building/v2'));
  console.log({ assets:m.assets.map(a=>a.file), uniqueBytes:m.uniqueResourceBytes, resources:Object.keys(m.resources).length, largestResource:Math.max(...Object.values(m.resources).map(r=>r.bytes)) });
}
