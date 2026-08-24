'use node';

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, resample, sparse, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { action } from './_generated/server';
import {
  MAX_OPTIMIZED_MODEL_BYTES,
  MAX_RAW_MODEL_BYTES,
  MAX_GLTF_TEXTURE_PIXELS,
  MODEL_PROCESSING_BUDGET_MS,
  validateGlbContainer,
  validateGltfComplexity,
  validateGltfTextureDimensions,
} from './lib/vehicleModelPolicy';

function validateSlug(value: string) {
  const slug = value.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) throw new Error('Geçersiz 3D model slug’ı.');
  return slug;
}

function assertBudget(startedAt: number) {
  if (Date.now() - startedAt > MODEL_PROCESSING_BUDGET_MS) throw new Error('3D model işleme zaman sınırını aştı. Modeli sadeleştirip yeniden deneyin.');
}

const boundedSharp = ((input: Parameters<typeof sharp>[0], options?: Parameters<typeof sharp>[1]) =>
  sharp(input, { ...options, limitInputPixels: MAX_GLTF_TEXTURE_PIXELS })) as typeof sharp;

export const optimizeAndRegister = action({
  args: {
    slug: v.string(),
    rawStorageId: v.id('_storage'),
    uploadToken: v.string(),
    originalFileName: v.string(),
  },
  returns: v.object({
    slug: v.string(),
    url: v.string(),
    originalSize: v.number(),
    optimizedSize: v.number(),
    meshCount: v.number(),
    textureCount: v.number(),
  }),
  handler: async (ctx, args) => {
    await ctx.runQuery(internal.vehicleModels.assertCurrentAdmin, {});
    const slug = validateSlug(args.slug);
    const startedAt = Date.now();
    let optimizedStorageId: typeof args.rawStorageId | undefined;
    try {
      await ctx.runMutation(internal.uploadSecurity.reserveAdminUpload, {
        token: args.uploadToken,
        storageId: args.rawStorageId,
        purpose: 'vehicle_model',
        targetKey: slug,
      });
      const blob = await ctx.storage.get(args.rawStorageId);
      if (!blob) throw new Error('Yüklenen dosya bulunamadı.');
      if (blob.size > MAX_RAW_MODEL_BYTES) throw new Error('Ham GLB dosyası en fazla 80 MB olabilir.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      validateGlbContainer(bytes);
      assertBudget(startedAt);

      const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
      const document = await io.readBinary(bytes);
      const root = document.getRoot();
      const meshCount = root.listMeshes().length;
      const textureCount = root.listTextures().length;
      const primitiveCount = root.listMeshes().reduce((sum, mesh) => sum + mesh.listPrimitives().length, 0);
      if (meshCount === 0) throw new Error('GLB dosyasında görüntülenecek mesh bulunamadı.');
      validateGltfComplexity({
        nodes: root.listNodes().length,
        meshes: meshCount,
        primitives: primitiveCount,
        accessors: root.listAccessors().length,
        textures: textureCount,
        materials: root.listMaterials().length,
      });
      for (const texture of root.listTextures()) {
        const [width, height] = texture.getSize() ?? [0, 0];
        validateGltfTextureDimensions(width, height);
      }
      assertBudget(startedAt);

      await document.transform(
        resample(),
        dedup(),
        flatten(),
        join(),
        weld(),
        sparse(),
        prune(),
        textureCompress({ encoder: boundedSharp, targetFormat: 'webp', resize: [1024, 1024] }),
      );

      const optimized = await io.writeBinary(document);
      assertBudget(startedAt);
      if (optimized.byteLength > MAX_OPTIMIZED_MODEL_BYTES) {
        throw new Error('Model optimize edildikten sonra 12 MB sınırını aşıyor. Dokuları veya poligon sayısını azaltın.');
      }
      validateGlbContainer(optimized);

      optimizedStorageId = await ctx.storage.store(new Blob([optimized], { type: 'model/gltf-binary' }));
      const url = await ctx.storage.getUrl(optimizedStorageId);
      if (!url) throw new Error('Optimize edilmiş model URL’si oluşturulamadı.');
      await ctx.runMutation(internal.vehicleModels.commitProcessed, {
        slug,
        rawStorageId: args.rawStorageId,
        optimizedStorageId,
        uploadToken: args.uploadToken,
        originalFileName: args.originalFileName,
        originalSize: blob.size,
        optimizedSize: optimized.byteLength,
      });
      return { slug, url, originalSize: blob.size, optimizedSize: optimized.byteLength, meshCount, textureCount };
    } catch (error) {
      await ctx.runMutation(internal.vehicleModels.discardUpload, {
        storageIds: optimizedStorageId ? [args.rawStorageId, optimizedStorageId] : [args.rawStorageId],
      }).catch(() => undefined);
      throw error;
    }
  },
});
