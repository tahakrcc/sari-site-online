export { addGalleryEnvironment } from './galleryEnvironment';
import * as THREE from 'three';
import { createModularGalleryScene } from './modularGalleryScene';
import { galleryBuildingScene } from '../../shared/galleryBuildingScene';
import type { GalleryBuildingState } from '../../shared/galleryBuilding';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export function createModularGalleryResourceCache() {
  const blobs = new Map<string, string>();
  return {
    blobs,
    disposed: false,
    dispose() { this.disposed = true; blobs.forEach(url => URL.revokeObjectURL(url)); blobs.clear(); },
  };
}

export async function loadModularGallery(loader: GLTFLoader, assets: Record<'ground' | 'upper' | 'roof', string>, resources: { url: string }[], state: GalleryBuildingState, name: string, cache?: ReturnType<typeof createModularGalleryResourceCache>) {
  if (cache?.disposed) throw new Error('Galeri sahnesi kapatıldı');
  const blobs = cache?.blobs ?? new Map<string, string>();
  const newlyCreated: string[] = [];
  const loaded: THREE.Object3D[] = [];
  const allowed = new Set(resources.map(r => r.url));
  const disposeAssets = () => {
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
    loaded.forEach(root => root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const mats = mesh.material ? Array.isArray(mesh.material) ? mesh.material : [mesh.material] : [];
      mats.forEach(mat => { materials.add(mat); Object.values(mat).forEach(value => { if (value instanceof THREE.Texture) textures.add(value); }); });
    }));
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
  };
  try {
    // Keep the native WebView bridge bounded while overlapping independent texture downloads.
    // Wait for the whole batch before leaving so a failed request cannot create a blob after cleanup.
    const assetUrls = new Set(Object.values(assets));
    const dependencies = resources.filter(resource => !assetUrls.has(resource.url) && !blobs.has(resource.url));
    for (let start = 0; start < dependencies.length; start += 3) {
      const batch = await Promise.allSettled(dependencies.slice(start, start + 3).map(async resource => {
        const response = await fetch(resource.url);
        if (!response.ok) throw new Error('Galeri dosyası yüklenemedi');
        const blob = await response.blob();
        if (cache?.disposed) throw new Error('Galeri sahnesi kapatıldı');
        blobs.set(resource.url, URL.createObjectURL(blob));
        newlyCreated.push(resource.url);
      }));
      const failure = batch.find(result => result.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    }
    for (const id of ['ground', 'upper', 'roof'] as const) {
      const response = await fetch(assets[id]);
      if (!response.ok) throw new Error('Galeri tanımı yüklenemedi');
      const json = await response.json();
      if (cache?.disposed) throw new Error('Galeri sahnesi kapatıldı');
      for (const part of [...(json.buffers ?? []), ...(json.images ?? [])]) {
        if (!part.uri) continue;
        const url = new URL(part.uri, assets[id]).href;
        if (!allowed.has(url) || !blobs.has(url)) throw new Error('Beklenmeyen galeri kaynağı');
        part.uri = blobs.get(url);
      }
      const gltf = await loader.parseAsync(JSON.stringify(json), '');
      loaded.push(gltf.scene);
      if (cache?.disposed) throw new Error('Galeri sahnesi kapatıldı');
    }
    const controller = createModularGalleryScene({ ground: loaded[0], upper: loaded[1], roof: loaded[2] });
    controller.update(state);
    const plan = galleryBuildingScene(state);
    const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let font = 150; const label = name.slice(0, 40).toLocaleUpperCase('tr-TR');
    do { ctx.font = `bold ${font}px sans-serif`; if (ctx.measureText(label).width < 1940) break; font -= 4; } while (font > 24);
    ctx.fillText(label, 1024, 128);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const geometry = new THREE.PlaneGeometry(11.5 * plan.sign.scaleX, 1.4375 * plan.sign.scaleY);
    const sign = new THREE.Mesh(geometry, material);
    sign.position.set(plan.sign.centerX, plan.sign.y, plan.sign.z + .04);
    controller.root.add(sign);
    let disposed = false;
    return { root: controller.root, plan, dispose() { if (disposed) return; disposed = true; geometry.dispose(); material.dispose(); texture.dispose(); controller.dispose(); disposeAssets(); } };
  } catch (error) {
    disposeAssets();
    if (cache) for (const url of newlyCreated) {
      const objectUrl = blobs.get(url);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      blobs.delete(url);
    }
    throw error;
  } finally { if (!cache) blobs.forEach(url => URL.revokeObjectURL(url)); }
}
