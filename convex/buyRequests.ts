import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { Doc } from './_generated/dataModel';
import { requirePlayer, currentPlayer } from './lib/players';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;
const REQUEST_TTL = 7 * DAY;
const buyRequestClientValidator = v.object({
  id: v.id('buyRequests'),
  galleryOwnerId: v.id('players'),
  galleryName: v.string(),
  brand: v.optional(v.string()),
  model: v.optional(v.string()),
  minYear: v.optional(v.number()),
  maxYear: v.optional(v.number()),
  maxMileage: v.optional(v.number()),
  maxPrice: v.number(),
  note: v.optional(v.string()),
  status: v.union(v.literal('active'), v.literal('closed')),
  expiresAt: v.string(),
  createdAt: v.string(),
});

// Eski hızlandırılmış sürede açılmış aktif talepler yaklaşık 14 saatte sona
// eriyordu. Oluşturulma tarihinden itibaren yedi günü garanti ederek bu kayıtları
// veri taşıması gerektirmeden gerçek takvime uyarlıyoruz.
export function buyRequestExpiry(r: Pick<Doc<'buyRequests'>, 'expiresAt' | 'createdAt'>): number {
  return Math.max(r.expiresAt, r.createdAt + REQUEST_TTL);
}

export function assertBuyRequestCriteria(args: { brand?: string; model?: string; minYear?: number; maxYear?: number; maxMileage?: number }) {
  const maxAllowedYear = new Date().getFullYear() + 2;
  if (args.model && !args.brand) throw new Error('Model seçildiğinde marka da belirtilmelidir.');
  for (const [label, value] of [['Minimum yıl', args.minYear], ['Maksimum yıl', args.maxYear]] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 1900 || value > maxAllowedYear)) throw new Error(`${label} geçersiz.`);
  }
  if (args.minYear !== undefined && args.maxYear !== undefined && args.minYear > args.maxYear) throw new Error('Yıl aralığı geçersiz.');
  if (args.maxMileage !== undefined && (!Number.isFinite(args.maxMileage) || args.maxMileage < 0 || args.maxMileage > 5_000_000)) throw new Error('Kilometre sınırı geçersiz.');
}

function toClient(r: Doc<'buyRequests'>) {
  return {
    id: r._id,
    galleryOwnerId: r.galleryOwnerId,
    galleryName: r.galleryName,
    brand: r.brand,
    model: r.model,
    minYear: r.minYear,
    maxYear: r.maxYear,
    maxMileage: r.maxMileage,
    maxPrice: r.maxPrice,
    note: r.note,
    status: r.status,
    expiresAt: iso(buyRequestExpiry(r)),
    createdAt: iso(r.createdAt),
  };
}

// Bir aracın bir alım talebinin kriterlerine uyup uymadığını kontrol eder.
export function vehicleMatchesRequest(vehicle: Doc<'vehicles'>, r: Doc<'buyRequests'>): boolean {
  const normalizeName = (name: string) => name.trim().normalize('NFC').toLocaleLowerCase('tr-TR');
  if (r.brand && normalizeName(vehicle.brand) !== normalizeName(r.brand)) return false;
  if (r.model && normalizeName(vehicle.model) !== normalizeName(r.model)) return false;
  if (r.minYear && vehicle.year < r.minYear) return false;
  if (r.maxYear && vehicle.year > r.maxYear) return false;
  if (r.maxMileage !== undefined && vehicle.mileage > r.maxMileage) return false;
  return true;
}

// Galeri yeni bir alım talebi (aranıyor ilanı) açar.
export const create = mutation({
  args: {
    brand: v.optional(v.string()),
    model: v.optional(v.string()),
    minYear: v.optional(v.number()),
    maxYear: v.optional(v.number()),
    maxMileage: v.optional(v.number()),
    maxPrice: v.number(),
    note: v.optional(v.string()),
  },
  returns: v.id('buyRequests'),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Alım talebi yalnızca galeri sahiplerine açıktır.');
    await checkRateLimit(ctx, player._id, 'buyRequest', 10, 60_000);
    assertAmount(args.maxPrice, 'Bütçe');
    assertBuyRequestCriteria(args);
    const now = Date.now();
    const requestId = await ctx.db.insert('buyRequests', {
      galleryOwnerId: player._id,
      galleryName: player.gallery.name,
      brand: args.brand?.trim() || undefined,
      model: args.model?.trim() || undefined,
      minYear: args.minYear,
      maxYear: args.maxYear,
      maxMileage: args.maxMileage,
      maxPrice: args.maxPrice,
      note: args.note?.trim().slice(0, 200) || undefined,
      status: 'active',
      expiresAt: now + REQUEST_TTL,
      createdAt: now,
    });
    await ctx.scheduler.runAt(now + REQUEST_TTL, internal.buyRequests.expireOne, { requestId });
    return requestId;
  },
});

export const close = mutation({
  args: { requestId: v.id('buyRequests') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) return null;
    if (request.galleryOwnerId !== player._id) throw new Error('Yalnızca kendi talebinizi kapatabilirsiniz.');
    await ctx.db.patch(request._id, { status: 'closed' });
    return null;
  },
});

// Aktif alım talepleri büyüdükçe ilk N kayıtta kesilmez. Süresi dolan kayıtlar
// `expireDue` tarafından kapatıldığı için sayfalama yalnızca kalıcı status alanını
// kullanır; istemci saatine bağlı yeni cache anahtarları üretilmez.
export const browsePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(buyRequestClientValidator),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    const result = await ctx.db
      .query('buyRequests')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .order('desc')
      .paginate(args.paginationOpts);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id, result.page.map((request) => request.galleryOwnerId)) : new Set<string>();
    return {
      ...result,
      page: result.page
        .filter((request) => !blockedIds.has(request.galleryOwnerId))
        .map(toClient),
    };
  },
});

// 1.0.2 mağaza istemcisinin sayfalama öncesi sözleşmesi. Yeni istemci
// `browsePaged` kullanır; eski istemci için sonuç en güncel 100 kayıtla sınırlı.
export const browse = query({
  args: {},
  returns: v.array(buyRequestClientValidator),
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    const items = await ctx.db
      .query('buyRequests')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .order('desc')
      .take(100);
    const blockedIds = me
      ? await blockedPlayerIds(ctx, me._id, items.map((request) => request.galleryOwnerId))
      : new Set<string>();
    return items.filter((request) => !blockedIds.has(request.galleryOwnerId)).map(toClient);
  },
});

// Galeriye araç önerme formu URL'den gelen bütçe ve galeri bilgisine güvenmez;
// aktif talebin güncel şartlarını doğrudan sunucudan okur.
export const getActive = query({
  args: { requestId: v.id('buyRequests') },
  returns: v.union(buyRequestClientValidator, v.null()),
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    // Süre sonu sunucudaki expireDue görevi tarafından status alanına işlenir.
    // İstemci saatini sorgu argümanı yapmak her saniye/dakika yeni cache anahtarı
    // üretirdi; tüm cihazlar artık aynı sunucu durumunu paylaşır.
    if (!request || request.status !== 'active') return null;
    const me = await currentPlayer(ctx);
    if (me && (await blockedPlayerIds(ctx, me._id, [request.galleryOwnerId])).has(request.galleryOwnerId)) return null;
    return toClient(request);
  },
});

// Galerinin kendi alım talepleri.
export const minePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(buyRequestClientValidator),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('buyRequests')
      .withIndex('by_gallery_createdAt', (q) => q.eq('galleryOwnerId', me._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(toClient) };
  },
});

// Süresi dolan talepleri temizler (cron).
export const expireDue = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), closed: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const page = await ctx.db
      .query('buyRequests')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .paginate({ cursor: args.cursor ?? null, numItems: 100 });
    let closed = 0;
    for (const r of page.page) {
      if (buyRequestExpiry(r) > now) continue;
      await ctx.db.patch(r._id, { status: 'closed' });
      closed += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.buyRequests.expireDue, {
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, closed, isDone: page.isDone };
  },
});

// Close at the actual deadline; the paged cron remains a fallback for older rows.
export const expireOne = internalMutation({
  args: { requestId: v.id('buyRequests') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request || request.status !== 'active') return null;
    const expiresAt = buyRequestExpiry(request);
    if (expiresAt > Date.now()) {
      await ctx.scheduler.runAt(expiresAt, internal.buyRequests.expireOne, args);
    } else {
      await ctx.db.patch(request._id, { status: 'closed' });
    }
    return null;
  },
});
