import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Document,NodeIO} from '@gltf-transform/core';
import {splitGalleryAssets} from './split-gallery-assets.mjs';

test('external package shares identical resources and preserves geometry through reload',async()=>{
 const root=await mkdtemp(join(tmpdir(),'gallery-split-'));
 try{
  const source=join(root,'source'),out=join(root,'output');await mkdir(source);
  const doc=new Document(),buffer=doc.createBuffer();
  const positions=doc.createAccessor().setType('VEC3').setArray(new Float32Array(900)).setBuffer(buffer);
  const mesh=doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION',positions));
  doc.createScene().addChild(doc.createNode('fixture').setMesh(mesh));
  const io=new NodeIO();for(const id of ['ground','upper','roof'])await io.write(join(source,id+'.glb'),doc);
  const manifest=await splitGalleryAssets(source,out,4096);
  assert.equal(manifest.assets.length,3);assert.equal(Object.keys(manifest.resources).length,1);
  assert(Object.values(manifest.resources).every(r=>r.bytes<=4096));
  for(const asset of manifest.assets){const restored=await io.read(join(out,asset.file));assert.deepEqual(restored.getRoot().listAccessors()[0].getArray(),positions.getArray());}
  await assert.rejects(splitGalleryAssets(source,source),/Expected/);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('rejects invalid size limits',async()=>{
 for(const limit of [0,-4,NaN,Infinity])await assert.rejects(splitGalleryAssets('a','b',limit));
});
