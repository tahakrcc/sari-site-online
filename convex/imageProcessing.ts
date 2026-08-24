'use node';

import sharp from 'sharp';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { action } from './_generated/server';
import { adminUploadPurposeValidator } from './uploadSecurity';
import { detectImageMagic, imageDimensionsValidationError, MAX_IMAGE_PIXELS } from './lib/imagePolicy';

const verifiedImageValidator = v.object({ storageId: v.id('_storage'), contentType: v.string(), width: v.number(), height: v.number() });

export async function decodeImage(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const magic = detectImageMagic(bytes);
  if (!magic) throw new Error('Dosya içeriği geçerli bir JPEG, PNG veya WebP değil.');
  const metadata = await sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
  if (metadata.format !== magic) throw new Error('Dosya uzantısı/içerik türü gerçek görüntü biçimiyle uyuşmuyor.');
  const contentType = `image/${magic}`;
  if (blob.type && blob.type !== contentType) throw new Error('Bildirilen içerik türü gerçek görüntü biçimiyle uyuşmuyor.');
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  const dimensionsError = imageDimensionsValidationError(width, height);
  if (dimensionsError) throw new Error(dimensionsError);
  return { contentType, width, height };
}

export const verifyListingImage = action({
  args: { token: v.string(), storageId: v.id('_storage') },
  returns: verifiedImageValidator,
  handler: async (ctx, args) => {
    const reservation = await ctx.runMutation(internal.uploadSecurity.reserveListingImage, args);
    if (reservation.state === 'verified') {
      const blob = await ctx.storage.get(args.storageId);
      if (!blob) throw new Error('Yüklenen dosya bulunamadı.');
      const decoded = await decodeImage(blob);
      return { storageId: args.storageId, ...decoded };
    }
    try {
      const blob = await ctx.storage.get(args.storageId);
      if (!blob) throw new Error('Yüklenen dosya bulunamadı.');
      const decoded = await decodeImage(blob);
      await ctx.runMutation(internal.uploadSecurity.completeListingImage, { ...args, ...decoded });
      return { storageId: args.storageId, ...decoded };
    } catch (error) {
      await ctx.runMutation(internal.uploadSecurity.discardReservedUpload, { ...args, admin: false }).catch(() => undefined);
      throw error;
    }
  },
});

export const verifyAdminImage = action({
  args: { token: v.string(), storageId: v.id('_storage'), purpose: adminUploadPurposeValidator, targetKey: v.string() },
  returns: verifiedImageValidator,
  handler: async (ctx, args) => {
    if (args.purpose === 'vehicle_model') throw new Error('3D model, fotoğraf doğrulama akışında kullanılamaz.');
    const reservation = await ctx.runMutation(internal.uploadSecurity.reserveAdminUpload, args);
    if (reservation.state === 'verified') {
      const blob = await ctx.storage.get(args.storageId);
      if (!blob) throw new Error('Yüklenen dosya bulunamadı.');
      const decoded = await decodeImage(blob);
      return { storageId: args.storageId, ...decoded };
    }
    try {
      const blob = await ctx.storage.get(args.storageId);
      if (!blob) throw new Error('Yüklenen dosya bulunamadı.');
      const decoded = await decodeImage(blob);
      await ctx.runMutation(internal.uploadSecurity.completeAdminImage, { ...args, ...decoded });
      return { storageId: args.storageId, ...decoded };
    } catch (error) {
      await ctx.runMutation(internal.uploadSecurity.discardReservedUpload, { token: args.token, storageId: args.storageId, admin: true }).catch(() => undefined);
      throw error;
    }
  },
});
