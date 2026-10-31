import { convexTest } from 'convex-test';
import { afterEach, expect, it, vi } from 'vitest';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import type { Id } from './_generated/dataModel';
import { CATALOG_SEED } from './lib/catalogSeed';
import { vehicleCatalog } from '../data/catalog';

const modules = import.meta.glob('./**/*.*s');
const repair = makeFunctionReference<'mutation'>('catalogRepair:fillMissingLocal');
const attach = makeFunctionReference<'mutation'>('catalogRepair:attachPreviewLocal');
afterEach(() => vi.unstubAllEnvs());

it('keeps all 112 unique models aligned between app and backend', () => {
  const appSlugs = vehicleCatalog.flatMap(b => b.models.map(m => m.model3d));
  const seedSlugs = CATALOG_SEED.map(m => m.model3d);
  expect(seedSlugs).toHaveLength(112);
  expect(new Set(seedSlugs).size).toBe(112);
  expect([...appSlugs].sort()).toEqual([...seedSlugs].sort());
});

it('fills missing records without overwriting existing values and is repeatable', async () => {
  vi.stubEnv('CONVEX_CLOUD_URL', 'http://127.0.0.1:3210');
  const t = convexTest(schema, modules);
  await t.run(async ctx => {
    const storageId = await ctx.storage.store(new Blob(['test'], { type: 'model/gltf-binary' }));
    for (const seed of CATALOG_SEED) await ctx.db.insert('vehicleModels', { slug: seed.model3d, storageId, updatedAt: 1 });
    await ctx.db.insert('vehicleCatalog', { ...CATALOG_SEED[0], baseMarketValue: 123, createdAt: 1 });
  });
  expect(await t.mutation(repair, {})).toEqual({ added: 111, existing: 1, missingFiles: [] });
  expect(await t.mutation(repair, {})).toEqual({ added: 0, existing: 112, missingFiles: [] });
  expect(await t.run(async ctx => (await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', CATALOG_SEED[0].model3d)).unique())?.baseMarketValue)).toBe(123);
});

it('does not create unusable catalog records when model files are missing', async () => {
  vi.stubEnv('CONVEX_CLOUD_URL', 'http://127.0.0.1:3210');
  const t = convexTest(schema, modules);
  const result = await t.mutation(repair, {});
  expect(result.added).toBe(0);
  expect(result.missingFiles).toHaveLength(112);
});

it('refuses nonlocal environments', async () => {
  vi.stubEnv('CONVEX_CLOUD_URL', 'https://example.convex.cloud');
  const t = convexTest(schema, modules);
  await expect(t.mutation(repair, {})).rejects.toThrow('LOCAL_CATALOG_REPAIR_ONLY');
});

it('fills empty previews but preserves existing photos and rejects invalid files', async () => {
  vi.stubEnv('CONVEX_CLOUD_URL', 'http://127.0.0.1:3210');
  const t = convexTest(schema, modules);
  const [photo, other, invalid] = await t.run(async ctx => {
    await ctx.db.insert('vehicleCatalog', { ...CATALOG_SEED[0], createdAt: 1 });
    return Promise.all(['image/png', 'image/png', 'text/plain'].map(async (type, index) => {
      const id = await ctx.storage.store(new Blob([`fixture-${index}`], { type }));
      // convex-test does not retain Blob MIME metadata; emulate the storage service.
      await (ctx.db as unknown as { patch(id: Id<'_storage'>, fields: { contentType: string }): Promise<void> }).patch(id, { contentType: type });
      return id;
    }));
  });
  const slug = CATALOG_SEED[0].model3d;
  await expect(t.mutation(attach, { slug, storageId: invalid })).rejects.toThrow('INVALID_PREVIEW');
  expect(await t.mutation(attach, { slug, storageId: photo })).toBe(true);
  expect(await t.mutation(attach, { slug, storageId: other })).toBe(false);
  expect(await t.run(async ctx => (await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', slug)).unique())?.photos)).toEqual([photo]);
});
