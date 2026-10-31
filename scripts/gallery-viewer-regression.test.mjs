import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';

const source = readFileSync(new URL('../components/3d/WebViewGalleryViewer.tsx', import.meta.url), 'utf8');
const script = source.slice(source.indexOf('const loader = new GLTFLoader();'), source.indexOf("window.addEventListener('pagehide'"));
function mount(count, garage = true) {
  const callbacks = [], frames = [], messages = [];
  let rejectBuilding;
  const building = new Promise((_, reject) => { rejectBuilding = reject; });
  const displayedCars = [];
  const context = vm.createContext({
    THREE, displayedCars, closed: false, modularBuilding: null,
    D: { cars: Array.from({ length: count }, (_, i) => 'car'+i), garageUrl: garage ? 'garage' : null,
      buildingPackage: { assets: {}, resources: [] }, buildingState: { garageOwned: true, equippedCustomizationIds: ['annex'] }, carHeading: 0 },
    GLTFLoader: class { load(url, done, progress, fail) { callbacks.push({ url, done, fail }); } },
    __SA_MODULAR__: { loadModularGallery: () => building },
    requestAnimationFrame: fn => frames.push(fn), requestRender() {},
    renderer: { render() {} }, scene: new THREE.Scene(), camera: {}, legacyBuilding: {}, controls: {},
    window: { __report: message => messages.push('ERR:'+message),
      ReactNativeWebView: { postMessage: message => messages.push(message) } },
  });
  vm.runInContext(script, context);
  const load = i => callbacks[i].done({ scene: new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), new THREE.MeshBasicMaterial()) });
  const flush = () => { while (frames.length) frames.shift()(); };
  const failBuilding = async () => { rejectBuilding(new Error('network')); await new Promise(resolve => setImmediate(resolve)); flush(); };
  return { callbacks, messages, displayedCars, load, flush, failBuilding, context };
}
for (const order of ['before', 'after']) test('building failure '+order+' car load never reports READY', async () => {
  const s = mount(1);
  if (order === 'before') await s.failBuilding();
  s.load(0); s.load(1);
  if (order === 'after') await s.failBuilding();
  s.flush();
  assert.equal(s.messages.length, 1);
  assert.match(s.messages[0], /^ERR:Galeri binası/);
  assert.equal(s.displayedCars[1].visible, false);
});
for (const count of [1, 2, 3]) test(count+' showcase positions and scales unchanged by hidden garage', async () => {
  const a = mount(count, false), b = mount(count, true);
  for (let i = 0; i < count; i++) { a.load(i); b.load(i); }
  b.load(count);
  await a.failBuilding(); await b.failBuilding();
  for (let i = 0; i < count; i++) {
    assert.deepEqual(a.displayedCars[i].position.toArray(), b.displayedCars[i].position.toArray());
    assert.deepEqual(a.displayedCars[i].scale.toArray(), b.displayedCars[i].scale.toArray());
  }
});
test('showcase sizes follow motorcycle, car and marine categories', () => {
  const s = mount(3, false);
  s.context.D.carCategories = ['motorcycle', 'automobile', 'marine'];
  s.context.D.categoryFootprints = { motorcycle: 2.3, automobile: 4.2, marine: 6.8 };
  s.context.D.defaultFootprint = 4.2;
  s.load(0); s.load(1); s.load(2);
  const sizes = s.displayedCars.map((car) => car.scale.x);
  assert.ok(sizes[0] < sizes[1]);
  assert.ok(sizes[1] < sizes[2]);
});
test('closing before queued ready callback suppresses READY', () => {
  const s = mount(0, false);
  vm.runInContext('buildingReady=true;reportReady();closed=true;', s.context);
  s.flush(); assert.deepEqual(s.messages, []);
});
test('successful readiness is emitted only once', () => {
  const s = mount(1, false); s.load(0);
  vm.runInContext('buildingReady=true;reportReady();reportReady();', s.context);
  s.flush(); assert.deepEqual(s.messages, ['READY']);
});
