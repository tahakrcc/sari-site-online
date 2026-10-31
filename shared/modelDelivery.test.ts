import { expect, it } from 'vitest';
import { modelDownloadSources } from './modelDelivery';
const id = 'kg2cfxw33vaw9mmbsfxt1vqnb18eqmap';
const url = `https://example.convex.cloud/api/storage/${id}?ext=.glb`;
const config = { enabled: 'true', convexUrl: 'https://example.convex.cloud', r2BaseUrl: 'https://models.example.com/pilot/', storageIds: id };
it('selects immutable pilot object and keeps exact Convex fallback', () => {
  expect(modelDownloadSources(url, config)).toEqual([`https://models.example.com/pilot/models/${id}.glb`, url]);
});
it.each([
  { enabled: 'false' }, { storageIds: '' }, { storageIds: 'another-storage-id' },
  { r2BaseUrl: 'http://models.example.com' }, { r2BaseUrl: 'https://user:secret@models.example.com' },
  { r2BaseUrl: 'https://models.example.com?token=abc' }, { r2BaseUrl: 'https://models.example.com#fragment' },
  { r2BaseUrl: 'https://bucket.r2.dev' }, { r2BaseUrl: 'https://example.convex.cloud' },
  { convexUrl: 'https://another.convex.cloud' }, { r2BaseUrl: 'invalid' },
])('falls back safely with disabled or invalid config %j', overrides => {
  expect(modelDownloadSources(url, { ...config, ...overrides })).toEqual([url]);
});
it.each(['file:///car.glb', 'https://untrusted.com/api/storage/'+id, 'https://example.convex.cloud/api/storage/../secret'])('does not reroute unrelated sources %s', other => {
  expect(modelDownloadSources(other, config)).toEqual([other]);
});

const token = '4aee56c4-c2b9-45f1-be87-3052831d2327';
const realUrl = `https://example.convex.cloud/api/storage/${token}?ext=.glb`;
it('maps a real Convex download UUID independently from its storage document ID', () => {
  const objectMap = JSON.stringify({ [token]: 'models/chevrol-corvet-c7-1024.glb' });
  expect(modelDownloadSources(realUrl, { ...config, objectMap })).toEqual([
    'https://models.example.com/pilot/models/chevrol-corvet-c7-1024.glb', realUrl,
  ]);
});
it.each(['broken', 'null', '[]', '{}', JSON.stringify({ [token]: '../private.glb' }),
  JSON.stringify({ [token]: 'models/../private.glb' }), JSON.stringify({ [token]: 'models/x.glb?token=x' }),
  JSON.stringify({ [token]: 'https://other.example/x.glb' }), JSON.stringify({ [token]: 42 }),
])('rejects invalid or missing explicit object mappings %s', objectMap => {
  expect(modelDownloadSources(realUrl, { ...config, objectMap })).toEqual([realUrl]);
});
it('does not use a valid map for a foreign origin or when disabled', () => {
  const objectMap = JSON.stringify({ [token]: 'models/car.glb' });
  const foreign = realUrl.replace('example.convex.cloud', 'untrusted.example');
  expect(modelDownloadSources(foreign, { ...config, objectMap })).toEqual([foreign]);
  expect(modelDownloadSources(realUrl, { ...config, objectMap, enabled: 'false' })).toEqual([realUrl]);
});
