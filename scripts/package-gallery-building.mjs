// Local staging only: no upload, deployment or changes to the source preview.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';
import sharp from 'sharp';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const parts = [
  { id: 'ground', source: 'galeri.glb', required: ['01_Ana_Bina', '02_Yan_Bina_Adayi', '03_Depo_Adayi', '05_Tabela', 'SIGN_TEXT_ANCHOR'] },
  { id: 'upper', source: 'ust-kat.glb', required: ['Ana_Bina__wall_front', 'Ust_Kat_Kapi_Yerine_Cephe'] },
  { id: 'roof', source: 'roof-details.glb', required: ['Ana_Bina__pipes'] },
];

export async function packageGallery(sourceDirectory, outputDirectory) {
  assert.notEqual(resolve(sourceDirectory), resolve(outputDirectory));
  const io = new NodeIO();
  const manifest = { version: 1, status: 'staged-not-published', assets: [] };
  await mkdir(outputDirectory, { recursive: true });
  for (const part of parts) {
    const sourcePath = join(sourceDirectory, part.source);
    const original = await readFile(sourcePath);
    const document = await io.readBinary(original);
    const removedNodes = [];
    for (const node of [...document.getRoot().listNodes()]) {
      if (part.id !== 'roof' && (/__(pipes|carbon|grey|roof)$/.test(node.getName()) || node.getName() === '04_Luks_Ic_Tasarim')) {
        removedNodes.push(node.getName());
        node.dispose();
      }
    }
    const geometrySignature = doc => doc.getRoot().listNodes().filter(n => n.getMesh()).map(n => ({
      name: n.getName(), matrix: n.getMatrix(),
      primitives: n.getMesh().listPrimitives().map(p => ({ mode: p.getMode(),
        attributes: p.listSemantics().sort().map(key => [key, hash(Buffer.from(p.getAttribute(key).getArray().buffer,
          p.getAttribute(key).getArray().byteOffset, p.getAttribute(key).getArray().byteLength))]),
        indices: p.getIndices() ? hash(Buffer.from(p.getIndices().getArray().buffer,
          p.getIndices().getArray().byteOffset, p.getIndices().getArray().byteLength)) : null,
      })),
    })).sort((a, b) => a.name.localeCompare(b.name));
    const geometryBefore = geometrySignature(document);
    await document.transform(prune({ keepLeaves: true, keepAttributes: true, keepIndices: true, keepSolidTextures: true, keepExtras: true }), dedup());
    // Re-encode PNG only when smaller; no resizing, geometry simplification or new decoder.
    for (const texture of document.getRoot().listTextures()) {
      if (texture.getMimeType() !== 'image/png') continue;
      const bytes = texture.getImage();
      const encoded = await sharp(bytes).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      if (encoded.length < bytes.length) {
        assert.deepEqual(await sharp(encoded).raw().toBuffer(), await sharp(bytes).raw().toBuffer());
        texture.setImage(encoded);
      }
    }
    const output = Buffer.from(await io.writeBinary(document));
    const verified = await io.readBinary(output);
    assert.deepEqual(geometrySignature(verified), geometryBefore, 'Retained geometry or transforms changed');
    const nodeNames = verified.getRoot().listNodes().map(n => n.getName());
    for (const name of part.required) assert(nodeNames.includes(name), `Missing ${part.id} node: ${name}`);
    const file = `${part.id}-${hash(output).slice(0, 16)}.glb`;
    await writeFile(join(outputDirectory, file), output);
    assert.equal(hash(await readFile(sourcePath)), hash(original), 'Source changed during packaging');
    manifest.assets.push({ id: part.id, file, sha256: hash(output), bytes: output.length,
      sourceSha256: hash(original), sourceBytes: original.length, removedNodes, nodeNames,
      checks: { retainedGeometryUnchanged: true, sourceUnchanged: true, requiredNodesPresent: true } });
  }
  await writeFile(join(outputDirectory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , source, output] = process.argv;
  assert(source && output, 'Usage: node scripts/package-gallery-building.mjs SOURCE OUTPUT');
  const manifest = await packageGallery(source, output);
  console.log(JSON.stringify(manifest.assets.map(({ id, bytes, sourceBytes }) => ({ id, bytes, sourceBytes })), null, 2));
}
