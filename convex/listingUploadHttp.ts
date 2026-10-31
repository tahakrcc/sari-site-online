import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { httpAction, type ActionCtx } from './_generated/server';
import { ALLOWED_IMAGE_CONTENT_TYPES, detectImageMagic, MAX_IMAGE_BYTES } from './lib/imagePolicy';

const responseHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
};

function failure(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...responseHeaders, 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function readPhotoWithinLimit(request: Request, contentType: string): Promise<Blob | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(Uint8Array.from(value).buffer);
    }
  } finally {
    reader.releaseLock();
  }
  return size > 0 ? new Blob(chunks, { type: contentType }) : null;
}

export const listingUploadOptions = httpAction(async () => new Response(null, { status: 204, headers: responseHeaders }));

// Convex'in genel upload URL'i dosyayı intent token'ına bağlamaz. Bu uç nokta
// dosyayı sakladıktan hemen sonra intent'e bağlar; yarım kalan yükleme böylece
// süre dolunca cleanupExpired tarafından bulunup silinebilir.
async function uploadPhoto(ctx: ActionCtx, request: Request, admin: boolean) {
  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  if (!token || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    return failure('Yükleme oturumu geçersiz.', 400);
  }
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) return failure('Fotoğraf boyutu en fazla 5 MB olabilir.', 413);
  const contentType = (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(contentType)) return failure('Yalnızca JPEG, PNG veya WebP fotoğraf yüklenebilir.', 415);
  // Geçersiz anonim istek gövdesini okumadan ve storage'a yazmadan kesilir.
  if (!await ctx.runQuery(internal.uploadSecurity.canUploadPhoto, { token, admin })) {
    return failure('Yükleme oturumu geçersiz veya süresi dolmuş.', 400);
  }
  if (!await ctx.runMutation(internal.uploadSecurity.startPhotoUpload, { token, admin })) {
    return failure('Yükleme oturumu kullanılıyor veya süresi dolmuş.', 400);
  }

  try {
    let blob: Blob | null;
    try {
      blob = await readPhotoWithinLimit(request, contentType);
    } catch {
      return failure('Fotoğraf okunamadı.', 400);
    }
    if (!blob) return failure('Fotoğraf boş veya 5 MB sınırını aşıyor.', 413);
    const magic = detectImageMagic(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
    if (!magic || `image/${magic}` !== contentType) return failure('Fotoğraf biçimi dosya içeriğiyle uyuşmuyor.', 415);

    let storageId: Id<'_storage'> | undefined;
    try {
      storageId = await ctx.storage.store(blob);
      if (admin) await ctx.runMutation(internal.uploadSecurity.bindAdminPhotoUpload, { token, storageId, contentType });
      else await ctx.runMutation(internal.uploadSecurity.bindListingUpload, { token, storageId, contentType });
    } catch {
      if (storageId) {
        try { await ctx.storage.delete(storageId); }
        catch { await ctx.runMutation(internal.uploadSecurity.enqueueOrphanStorage, { storageId }); }
      }
      return failure('Yükleme oturumu geçersiz veya süresi dolmuş. Fotoğrafı tekrar deneyin.', 400);
    }
    return new Response(JSON.stringify({ storageId }), {
      status: 200,
      headers: { ...responseHeaders, 'content-type': 'application/json; charset=utf-8' },
    });
  } finally {
    await ctx.runMutation(internal.uploadSecurity.releasePhotoUpload, { token, admin }).catch(() => undefined);
  }
}

export const listingPhotoUpload = httpAction((ctx, request) => uploadPhoto(ctx, request, false));
export const adminPhotoUpload = httpAction((ctx, request) => uploadPhoto(ctx, request, true));
