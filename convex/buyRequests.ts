import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { requirePlayer, currentPlayer } from './lib/players';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { GAME_SPEED } from './lib/gameTime';

const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;
// ~7 oyun-günü (oyun 12× hızlı → gerçek zamanda 7*DAY/12 ≈ 14 saat).
const REQUEST_TTL = (7 * DAY) / GAME_SPEED;
const LIST_LIMIT = 200;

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
    expiresAt: iso(r.expiresAt),
    createdAt: iso(r.createdAt),
  };
}

// Bir aracın bir alım talebinin kriterlerine uyup uymadığını kontrol eder.
export function vehicleMatchesRequest(vehicle: Doc<'vehicles'>, r: Doc<'buyRequests'>): boolean {
  if (r.brand && vehicle.brand.toLocaleLowerCase('tr-TR') !== r.brand.toLocaleLowerCase('tr-TR')) return false;
  if (r.model && vehicle.model.toLocaleLowerCase('tr-TR') !== r.model.toLocaleLowerCase('tr-TR')) return false;
  if (r.minYear && vehicle.year < r.minYear) return false;
  if (r.maxYear && vehicle.year > r.maxYear) return false;
  if (r.maxMileage && vehicle.mileage > r.maxMileage) return false;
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
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Alım talebi yalnızca galeri sahiplerine açıktır.');
    await checkRateLimit(ctx, player._id, 'buyRequest', 10, 60_000);
    assertAmount(args.maxPrice, 'Bütçe');
    const now = Date.now();
    return ctx.db.insert('buyRequests', {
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
  },
});

export const close = mutation({
  args: { requestId: v.id('buyRequests') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) return;
    if (request.galleryOwnerId !== player._id) throw new Error('Yalnızca kendi talebinizi kapatabilirsiniz.');
    await ctx.db.patch(request._id, { status: 'closed' });
  },
});

// Aktif (süresi dolmamış) alım talepleri — herkes görüntüler ve aracıyla yanıt verir.
export const browse = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const items = await ctx.db
      .query('buyRequests')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(LIST_LIMIT);
    return items.filter((r) => r.expiresAt > now).sort((a, b) => b.createdAt - a.createdAt).map(toClient);
  },
});

// Galerinin kendi alım talepleri.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    if (!me) return [];
    const items = await ctx.db.query('buyRequests').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', me._id)).collect();
    return items.sort((a, b) => b.createdAt - a.createdAt).map(toClient);
  },
});

// Süresi dolan talepleri temizler (cron).
export const expireDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const active = await ctx.db.query('buyRequests').withIndex('by_status', (q) => q.eq('status', 'active')).collect();
    for (const r of active) if (r.expiresAt <= now) await ctx.db.patch(r._id, { status: 'closed' });
  },
});
