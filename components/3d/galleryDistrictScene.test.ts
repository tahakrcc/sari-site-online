// @vitest-environment node
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { galleryDistrictHtml } from './galleryDistrictScene';
describe('city district scene', () => {
  it('keeps hostile gallery names inside JSON and both inline scripts parse', () => {
    const html = galleryDistrictHtml([{ ownerId: 'a', name: '</script><script>alert(1)</script>', logoText: 'SA', tier: 3 }]);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(3);
    scripts.forEach(([, script]) => expect(() => new Script(script)).not.toThrow());
    expect(html).not.toContain('</script><script>alert(1)');
  });
  it('keeps only one building in the scene when a city has many galleries', () => {
    const html = galleryDistrictHtml(Array.from({ length: 20 }, (_, i) => ({ ownerId: `owner-${i}`, name: `Gallery ${i}`, logoText: 'SA', tier: 1 })));
    expect(html).toContain('owner-0');
    expect(html).not.toContain('owner-1');
  });
});

import * as THREE from 'three';
import { GALLERY_BUILDING_SCRIPT } from './galleryBuildingScript';
import { runInNewContext } from 'node:vm';
function districtHarness(deferred = false) {
  const buildings: { resolve: (value: any) => void; reject: (error: Error) => void }[] = [];
  let render: ((now: number) => void) | undefined;
  let now = 0;
  const events: Record<string, (event: any) => void> = {};
  const messages: any[] = [];
  const cameraX: number[] = [];
  const loads: string[] = [];
  const pending: { ok: (gltf: { scene: THREE.Group }) => void; fail: () => void }[] = [];
  const canvas = { addEventListener: (type: string, fn: any) => { events[type] = fn; }, setPointerCapture() {} };
  const win: any = { __SA_THREE__: { ...THREE, WebGLRenderer: class { domElement = canvas; setPixelRatio() {} setSize() {} render(_scene: unknown, camera: THREE.Camera) { cameraX.push(camera.position.x); } }, PMREMGenerator: class { fromScene() { return { texture: null }; } dispose() {} } }, __SA_RoomEnvironment__: class { dispose() {} }, __SA_GLTFLoader__: class { load(url: string, _ok: any, _progress: any, fail: any) { loads.push(url); pending.push({ ok: _ok, fail }); if (!deferred) fail(); } }, ReactNativeWebView: { postMessage: (v: string) => messages.push(JSON.parse(v)) }, addEventListener() {} };
  const html = galleryDistrictHtml(Array.from({ length: 3 }, (_, i) => ({ ownerId: `${i}`, name: `Gallery ${i}`, logoText: 'G', tier: 1 })));
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)![1].replace(GALLERY_BUILDING_SCRIPT, 'function createGalleryBuilding(){return new T.Group();}');
  runInNewContext(script, { __SA_MODULAR__: { addGalleryEnvironment: () => new THREE.Group(), createModularGalleryResourceCache: () => ({ dispose() {} }), loadModularGallery: () => new Promise((resolve, reject) => buildings.push({ resolve, reject })) }, window: win, document: { hidden: false, body: { appendChild() {} }, addEventListener() {} }, innerWidth: 400, innerHeight: 500, devicePixelRatio: 1, performance: { now: () => now }, requestAnimationFrame: (fn: (now: number) => void) => { render = fn; return 1; }, cancelAnimationFrame() {}, Map, Math, Number });
  render?.(now);
  const pointer = (type: string, id: number, x: number, y: number) => events[type]({ pointerId: id, clientX: x, clientY: y });
  const tick = (time: number) => { now = time; const frame = render; render = undefined; frame?.(now); };
  return { win, messages, events, pointer, loads, pending, buildings, tick, cameraX };
}
describe('district camera gestures', () => {
  it('cannot select another building inside a single-gallery scene', () => {
    const h = districtHarness();
    h.win.restoreView({ x: 5, zoom: .7 });
    h.win.selectGallery(2);
    expect(h.messages.at(-1)).toMatchObject({ type: 'view', index: 0, x: 0, zoom: .7 });
  });
  it('dragging stays around the selected gallery without opening details', () => {
    const h = districtHarness();
    h.pointer('pointerdown', 1, 300, 200); h.pointer('pointermove', 1, 200, 200); h.pointer('pointerup', 1, 200, 200);
    const view = h.messages.at(-1);
    expect(view.type).toBe('view'); expect(view.x).toBeGreaterThan(0); expect(view.x).toBeLessThanOrEqual(5);
    expect(h.messages.some(m => m.type === 'open' || m.type === 'vehicle')).toBe(false);
  });
  it('pinching changes distance and never opens a gallery', () => {
    const h = districtHarness();
    h.pointer('pointerdown', 1, 100, 100); h.pointer('pointerdown', 2, 200, 100);
    h.pointer('pointermove', 2, 300, 100); h.pointer('pointerup', 2, 300, 100); h.pointer('pointerup', 1, 100, 100);
    expect(h.messages.at(-1)).toMatchObject({ type: 'view', zoom: .55 });
    expect(h.messages.some(m => m.type === 'open' || m.type === 'vehicle')).toBe(false);
  });
  it('restoration clamps invalid out-of-street camera values', () => {
    const h = districtHarness();
    h.win.restoreView({ x: 900, zoom: 20 }); h.win.selectGallery(1);
    expect(h.messages.at(-1)).toMatchObject({ x: 0, zoom: 1.8 });
  });
});

it('restored camera reports the visible gallery to the native card', () => {
  const h = districtHarness();
  h.win.restoreView({ x: 40, zoom: 1 });
  expect(h.messages.at(-1)).toMatchObject({ type: 'focus', index: 0 });
});
it('failed models retry explicitly without an uncontrolled retry loop', () => {
  const h = districtHarness();
  h.win.updateCars([{ id: 'car', index: 0, url: 'https://example.com/car.glb' }]);
  expect(h.loads).toHaveLength(1);
  h.win.retryCars();
  expect(h.loads).toHaveLength(2);
  expect(h.messages.at(-1)).toMatchObject({ type: 'carErrors', cars: [{ id: 'car' }] });
});


it('does not download a vehicle belonging to another gallery', () => {
  const h = districtHarness(true);
  h.win.updateCars([{ id: 'car', index: 2, url: 'https://example.com/car.glb' }]);
  expect(h.loads).toHaveLength(0);
});

it('ignores a delayed failure from a removed or replaced model request', () => {
  const h = districtHarness(true);
  h.win.updateCars([{ id: 'car', index: 0, url: 'https://example.com/old.glb' }]);
  h.win.updateCars([{ id: 'car', index: 0, url: 'https://example.com/new.glb' }]);
  h.messages.length = 0;
  h.pending[0].fail();
  expect(h.messages).toHaveLength(0);
  h.pending[1].fail();
  expect(h.messages.at(-1)).toMatchObject({ type: 'carErrors', cars: [{ id: 'car', index: 0, url: 'https://example.com/new.glb' }] });
});

it('clears failure state when failed vehicles leave and when retry begins', () => {
  const h = districtHarness(true);
  h.win.updateCars([{ id: 'car', index: 0, url: 'https://example.com/car.glb' }]);
  h.pending[0].fail();
  h.win.retryCars();
  expect(h.messages.at(-1)).toMatchObject({ type: 'carErrors', cars: [] });
  h.pending[1].fail();
  h.win.updateCars([]);
  expect(h.messages.at(-1)).toMatchObject({ type: 'carErrors', cars: [] });
});


it('reports ready after only the selected modular building loads', async () => {
  const h = districtHarness();
  expect(h.messages.some(m => m.type === 'ready')).toBe(false);
  expect(h.buildings).toHaveLength(1);
  h.buildings[0].resolve({ root: new THREE.Group(), dispose() {} });
  await new Promise(resolve => setImmediate(resolve));
  expect(h.buildings).toHaveLength(1);
  expect(h.messages.some(m => m.type === 'ready')).toBe(true);
});
it('moves the actual 3D camera to a newly loaded gallery and releases the old model', async () => {
  const h = districtHarness();
  let released = 0;
  const plan = { bounds: { center: 0, width: 12 } };
  h.buildings[0].resolve({ root: new THREE.Group(), plan, dispose() { released++; } });
  await new Promise(resolve => setImmediate(resolve));
  h.win.visitGallery({ ownerId: 'new', name: 'Yeni Galeri', logoText: 'YG', tier: 1 }, { floorCount: 1 }, 1, false);
  expect(h.buildings).toHaveLength(2);
  expect(h.messages.some(m => m.type === 'arrived')).toBe(false);
  h.buildings[1].resolve({ root: new THREE.Group(), plan, dispose() {} });
  await new Promise(resolve => setImmediate(resolve));
  h.tick(425);
  expect(h.messages.some(m => m.type === 'arrived')).toBe(false);
  h.tick(850);
  expect(h.messages.at(-1)).toMatchObject({ type: 'arrived', ownerId: 'new' });
  expect(released).toBe(1);
  h.win.visitGallery({ ownerId: 'old', name: 'İlk Galeri', logoText: 'İG', tier: 1 }, { floorCount: 1 }, -1, false);
  h.buildings[2].resolve({ root: new THREE.Group(), plan, dispose() {} });
  await new Promise(resolve => setImmediate(resolve));
  h.tick(1275);
  h.tick(1700);
  expect(h.messages.filter(m => m.type === 'arrived').map(m => m.ownerId)).toEqual(['new', 'old']);
});
it('starts moving away from the current gallery while the next model loads', async () => {
  const h = districtHarness(true);
  const plan = { bounds: { center: 0, width: 12 } };
  h.buildings[0].resolve({ root: new THREE.Group(), plan, dispose() {} });
  await new Promise(resolve => setImmediate(resolve));
  h.tick(0);
  const startingX = h.cameraX.at(-1)!;
  h.win.visitGallery({ ownerId: 'next', name: 'Yeni Galeri', logoText: 'YG', tier: 1 }, { floorCount: 1 }, 1, false);
  h.tick(225);
  expect(h.cameraX.at(-1)!).toBeGreaterThan(startingX);
  expect(h.messages.some(m => m.type === 'arrived')).toBe(false);
});
it('a building download failure reports an error without claiming ready', async () => {
  const h = districtHarness();
  h.buildings[0].reject(new Error('offline'));
  await new Promise(resolve => setImmediate(resolve));
  expect(h.messages.at(-1)).toMatchObject({ type: 'error' });
  expect(h.messages.some(m => m.type === 'ready')).toBe(false);
});
