import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createModularGalleryResourceCache, loadModularGallery } from './modularGalleryLoader';
const assets = { ground: 'https://models.test/ground.gltf', upper: 'https://models.test/upper.gltf', roof: 'https://models.test/roof.gltf' };
const resources = [...Object.values(assets), 'https://models.test/a.bin'].map(url => ({ url }));
afterEach(() => vi.unstubAllGlobals());
it('loads the complete package, rewrites only allowed dependencies and disposes resources', async () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 100 }), fillText: vi.fn() }) }) });
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('.bin') ? new Response(new Uint8Array([1])) : new Response(JSON.stringify({ buffers: [{ uri: 'a.bin' }] }))));
  const material = new THREE.MeshStandardMaterial(); const dispose = vi.spyOn(material, 'dispose');
  const parseAsync = vi.fn(async (text: string) => {
    expect(JSON.parse(text).buffers[0].uri).toMatch(/^blob:/);
    const scene = new THREE.Group(); const wall = new THREE.Mesh(new THREE.BoxGeometry(), material); wall.name = 'Ana_Bina__wall_front'; scene.add(wall);
    return { scene };
  });
  const result = await loadModularGallery({ parseAsync } as any, assets, resources, { floorCount: 3 }, 'TAHA GALERİ');
  expect(parseAsync).toHaveBeenCalledTimes(3); expect(result.plan.layout.floors).toBe(3);
  expect(revoke).toHaveBeenCalledOnce(); result.dispose(); result.dispose(); expect(dispose).toHaveBeenCalledOnce();
  revoke.mockRestore();
});
it('rejects an unlisted resource before parsing a model', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('.bin') ? new Response(new Uint8Array([1])) : new Response(JSON.stringify({ images: [{ uri: 'https://other.test/tracker' }] }))));
  const parseAsync = vi.fn();
  await expect(loadModularGallery({ parseAsync } as any, assets, resources, {}, 'Test')).rejects.toThrow('Beklenmeyen');
  expect(parseAsync).not.toHaveBeenCalled();
});
it('rejects partial downloads without showing a partial building', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
  const parseAsync = vi.fn();
  await expect(loadModularGallery({ parseAsync } as any, assets, resources, {}, 'Test')).rejects.toThrow('yüklenemedi');
  expect(parseAsync).not.toHaveBeenCalled();
});
it('reuses large resources across gallery transitions and releases them when the district closes', async () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 100 }), fillText: vi.fn() }) }) });
  const fetchMock = vi.fn(async (url: string) => url.endsWith('.bin')
    ? new Response(new Uint8Array([1]))
    : new Response(JSON.stringify({ buffers: [{ uri: 'a.bin' }] })));
  vi.stubGlobal('fetch', fetchMock);
  const parseAsync = vi.fn(async () => {
    const scene = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    wall.name = 'Ana_Bina__wall_front'; scene.add(wall);
    return { scene };
  });
  const cache = createModularGalleryResourceCache();
  const first = await loadModularGallery({ parseAsync } as any, assets, resources, {}, 'First', cache);
  first.dispose();
  const second = await loadModularGallery({ parseAsync } as any, assets, resources, {}, 'Second', cache);
  second.dispose();
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('.bin'))).toHaveLength(1);
  expect(parseAsync).toHaveBeenCalledTimes(6);
  expect(cache.blobs.size).toBe(1);
  cache.dispose();
  expect(cache.blobs.size).toBe(0);
  await expect(loadModularGallery({ parseAsync } as any, assets, resources, {}, 'Late', cache)).rejects.toThrow('kapatıldı');
});
