import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { optimizeModel } from './optimize-large-models.mjs';

test('rejects source overwrite before reading a file', async () => {
  await assert.rejects(optimizeModel('/tmp/source.glb', '/tmp/source.glb'), /Source must not/);
});

test('rejects unsupported texture limits', async () => {
  await assert.rejects(optimizeModel('/tmp/source.glb', '/tmp/result.glb', 8192), /Supported texture/);
});

test('round trip preserves geometry, material, pixels and source; refuses replacing output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'model-optimization-'));
  try {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const positions = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer);
    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#336699' } }).png({ compressionLevel: 0 }).toBuffer();
    const texture = doc.createTexture('test').setMimeType('image/png').setImage(png);
    const material = doc.createMaterial().setBaseColorTexture(texture).setMetallicFactor(0.5);
    const primitive = doc.createPrimitive().setAttribute('POSITION', positions).setMaterial(material);
    const node = doc.createNode().setMesh(doc.createMesh().addPrimitive(primitive)).setTranslation([1, 2, 3]);
    doc.createScene().addChild(node);
    const source = join(directory, 'source.glb');
    const destination = join(directory, 'candidate.glb');
    const bytes = await new NodeIO().writeBinary(doc);
    await writeFile(source, bytes);
    const result = await optimizeModel(source, destination);
    assert(result.optimizedBytes < result.originalBytes);
    assert.equal(result.geometryUnchanged, true);
    assert.equal(result.textures[0].resizedPixelsLossless, true);
    assert.deepEqual(await readFile(source), Buffer.from(bytes));
    const candidate = await readFile(destination);
    await assert.rejects(optimizeModel(source, destination), /EEXIST/);
    assert.deepEqual(await readFile(destination), candidate);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects invalid custom byte budgets before reading files', async () => {
  for (const limit of [0, -1, NaN, Infinity]) {
    await assert.rejects(optimizeModel('source.glb', 'destination.glb', 2048, limit), /Invalid candidate byte limit/);
  }
});
