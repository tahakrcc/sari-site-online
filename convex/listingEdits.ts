import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import { MutationCtx, query } from './_generated/server';
import { requireShareableInspection, shareableInspection } from './lib/inspection';
import { notify } from './lib/notify';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertAmount } from './lib/validate';
import { enqueuePriceDropFanout } from './lib/notificationFanout';
import { buildListingSearchTokens } from '../shared/search';
import { LISTING_EDIT_APPROVAL_TTL_MS } from '../shared/listingEdits';

const statusValidator = v.union(
  v.literal('pending'),
  v.literal('approved'),
  v.literal('auto_approved'),
  v.literal('rejected'),
  v.literal('cancelled'),
);

const proposedValidator = v.object({
  title: v.string(),
  price: v.number(),
  location: v.string(),
  description: v.string(),
  inspectionShared: v.boolean(),
});

type ProposedEdit = {
  title: string;
  price: number;
  location: string;
  description: string;
  inspectionShared: boolean;
};

function normalizedEdit(args: ProposedEdit): ProposedEdit {
  const title = args.title.trim().slice(0, 80);
  const location = args.location.trim().slice(0, 80);
  const description = args.description.trim().slice(0, 2_000);
  if (title.length < 3) throw new Error('İlan başlığı en az 3 karakter olmalıdır.');
  if (location.length < 2) throw new Error('Geçerli bir konum girin.');
  assertAmount(args.price, 'İlan fiyatı');
  return { title, price: args.price, location, description, inspectionShared: args.inspectionShared };
}

function hasChanges(listing: Doc<'listings'>, proposed: ProposedEdit) {
  return listing.title !== proposed.title
    || listing.price !== proposed.price
    || listing.location !== proposed.location
    || (listing.description ?? '') !== proposed.description
    || Boolean(listing.inspectionShared) !== proposed.inspectionShared;
}

async function applyListingEdit(
  ctx: MutationCtx,
  listing: Doc<'listings'>,
  proposed: ProposedEdit,
) {
  if (proposed.inspectionShared) await requireShareableInspection(ctx, listing);

  await ctx.db.patch(listing._id, {
    title: proposed.title,
    price: proposed.price,
    ...(listing.consignedById && proposed.price !== listing.price
      ? { consignmentMinimumSalePrice: proposed.price }
      : {}),
    location: proposed.location,
    description: proposed.description,
    inspectionShared: proposed.inspectionShared,
    searchTokens: buildListingSearchTokens([
      listing.gameId,
      listing.vehicleGameId,
      proposed.title,
      listing.brand,
      listing.model,
      listing.trim,
      listing.year,
      listing.mileage,
      listing.fuel,
      listing.transmission,
      listing.color,
      listing.categoryLabel,
      listing.bodyType,
      proposed.location,
      listing.galleryName ?? listing.sellerName,
      listing.specialName,
      listing.serialNumber,
      proposed.description,
    ]),
  });

  if (proposed.price < listing.price) {
    const sellerId = ctx.db.normalizeId('players', listing.sellerId);
    if (!sellerId) throw new Error('İlan satıcısı bulunamadı.');
    await enqueuePriceDropFanout(ctx, {
      listingGameId: listing.gameId,
      vehicleGameId: listing.vehicleGameId,
      sellerId,
      listingTitle: proposed.title,
      oldPrice: listing.price,
      newPrice: proposed.price,
      galleryOwnerId: listing.listedByGalleryId ? sellerId : undefined,
      galleryTitle: listing.listedByGalleryId ? `${listing.galleryName ?? listing.sellerName} fiyat düşürdü` : undefined,
      galleryMessage: listing.listedByGalleryId
        ? `${listing.brand} ${listing.model} artık ${new Intl.NumberFormat('tr-TR').format(proposed.price)} ₺.`
        : undefined,
    });
  }
}

async function resolvePending(
  ctx: MutationCtx,
  request: Doc<'listingEditRequests'>,
  resolution: 'approved' | 'auto_approved',
) {
  if (request.status !== 'pending') return request.status;
  if (resolution === 'auto_approved' && request.proposed.price !== request.original.price) {
    const now = Date.now();
    await ctx.db.patch(request._id, { status: 'cancelled', resolvedAt: now });
    await notify(ctx, {
      playerId: request.requesterId,
      listingGameId: request.listingGameId,
      vehicleGameId: request.vehicleGameId,
      type: 'gallery_update',
      title: 'Fiyat değişikliği onaylanmadı',
      message: 'Araç sahibi süre içinde açık onay vermediği için konsinye ilan fiyatı değişmedi.',
      data: { url: `/listing/${request.listingGameId}` },
    });
    return 'cancelled' as const;
  }
  const listing = await ctx.db
    .query('listings')
    .withIndex('by_gameId', (q) => q.eq('gameId', request.listingGameId))
    .unique();
  const vehicle = await ctx.db
    .query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', request.vehicleGameId))
    .unique();
  const stillValid = Boolean(
    listing
      && listing.status === 'active'
      && listing.sellerId === request.requesterId
      && listing.price === request.original.price
      && vehicle
      && vehicle.ownerType === 'player'
      && vehicle.ownerId === request.ownerId,
  );
  const now = Date.now();
  if (!listing || !stillValid) {
    await ctx.db.patch(request._id, { status: 'cancelled', resolvedAt: now });
    await notify(ctx, {
      playerId: request.requesterId,
      listingGameId: request.listingGameId,
      vehicleGameId: request.vehicleGameId,
      type: 'gallery_update',
      title: 'İlan düzenleme isteği iptal edildi',
      message: 'İlan fiyatı veya araç sahipliği değiştiği için bekleyen düzenleme uygulanmadı.',
      data: { url: `/listing/${request.listingGameId}` },
    });
    return 'cancelled' as const;
  }

  const proposed = { ...request.proposed };
  if (proposed.inspectionShared && !(await shareableInspection(ctx, listing))) proposed.inspectionShared = false;
  await applyListingEdit(ctx, listing, proposed);
  await ctx.db.patch(request._id, { status: resolution, resolvedAt: now });
  await notify(ctx, {
    playerId: request.requesterId,
    listingGameId: request.listingGameId,
    vehicleGameId: request.vehicleGameId,
    type: 'gallery_update',
    title: resolution === 'approved' ? 'İlan düzenlemesi onaylandı' : 'İlan düzenlemesi otomatik onaylandı',
    message: `${listing.brand} ${listing.model} ilanındaki değişiklikler uygulandı.`,
    data: { url: `/listing/${request.listingGameId}` },
  });
  return resolution;
}

export const submit = mutation({
  args: {
    listingGameId: v.string(),
    proposed: proposedValidator,
  },
  returns: v.union(
    v.object({ mode: v.literal('applied'), requestId: v.null() }),
    v.object({ mode: v.literal('pending'), requestId: v.id('listingEditRequests') }),
  ),
  handler: async (ctx, args): Promise<
    { mode: 'applied'; requestId: null }
    | { mode: 'pending'; requestId: Id<'listingEditRequests'> }
  > => {
    const requester = await requirePlayer(ctx);
    if (!requester.gallery) throw new Error('İlan düzenleme yalnızca galerilere açıktır.');
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan aktif değil.');
    if (listing.sellerId !== requester._id) {
      throw new Error('Bu ilanı düzenleme yetkiniz yok.');
    }
    const proposed = normalizedEdit(args.proposed);
    if (proposed.inspectionShared) await requireShareableInspection(ctx, listing);
    if (!hasChanges(listing, proposed)) throw new Error('İlanda değiştirilen bir alan bulunmuyor.');

    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');

    const vehicleOwnerId = vehicle.ownerType === 'player'
      ? ctx.db.normalizeId('players', vehicle.ownerId)
      : null;
    if (vehicleOwnerId === requester._id) {
      await applyListingEdit(ctx, listing, proposed);
      return { mode: 'applied', requestId: null };
    }
    if (!vehicleOwnerId || listing.consignedById !== vehicleOwnerId) {
      throw new Error('Araç sahibi doğrulanamadı; düzenleme isteği gönderilemedi.');
    }

    const pending = await ctx.db
      .query('listingEditRequests')
      .withIndex('by_listingGameId_and_status', (q) => q.eq('listingGameId', listing.gameId).eq('status', 'pending'))
      .first();
    if (pending) throw new Error('Bu ilan için zaten bekleyen bir düzenleme isteği var.');

    const now = Date.now();
    const expiresAt = now + LISTING_EDIT_APPROVAL_TTL_MS;
    const requestId = await ctx.db.insert('listingEditRequests', {
      listingGameId: listing.gameId,
      vehicleGameId: listing.vehicleGameId,
      requesterId: requester._id,
      ownerId: vehicleOwnerId,
      proposed,
      original: {
        title: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`,
        price: listing.price,
        location: listing.location,
        description: listing.description ?? '',
        inspectionShared: Boolean(listing.inspectionShared),
      },
      status: 'pending',
      expiresAt,
      createdAt: now,
    });
    await notify(ctx, {
      playerId: vehicleOwnerId,
      listingGameId: listing.gameId,
      vehicleGameId: listing.vehicleGameId,
      type: 'listing_edit_approval',
      title: 'İlan düzenleme onayı',
      message: proposed.price !== listing.price
        ? `${requester.gallery.name}, ${listing.brand} ${listing.model} ilanında fiyat değişikliği önerdi. Açıkça onaylamazsan 24 saat sonunda istek iptal edilecek.`
        : `${requester.gallery.name}, ${listing.brand} ${listing.model} ilanında değişiklik önerdi. 24 saat içinde reddetmezsen otomatik onaylanacak.`,
      data: { url: `/listing/edit-request/${requestId}` },
    });
    await ctx.scheduler.runAt(expiresAt, internal.listingEdits.autoApprove, { requestId });
    return { mode: 'pending', requestId };
  },
});

export const getRequest = query({
  args: { requestId: v.id('listingEditRequests') },
  returns: v.union(v.null(), v.object({
    id: v.id('listingEditRequests'),
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    requesterName: v.string(),
    ownerName: v.string(),
    role: v.union(v.literal('owner'), v.literal('requester')),
    proposed: proposedValidator,
    status: statusValidator,
    expiresAt: v.number(),
    createdAt: v.number(),
    listing: v.object({
      title: v.string(),
      brand: v.string(),
      model: v.string(),
      price: v.number(),
      location: v.string(),
      description: v.string(),
      inspectionShared: v.boolean(),
      active: v.boolean(),
    }),
  })),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return null;
    const request = await ctx.db.get(args.requestId);
    if (!request || (request.ownerId !== me._id && request.requesterId !== me._id)) return null;
    const [listing, requester, owner] = await Promise.all([
      ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', request.listingGameId)).unique(),
      ctx.db.get(request.requesterId),
      ctx.db.get(request.ownerId),
    ]);
    if (!listing) return null;
    return {
      id: request._id,
      listingGameId: request.listingGameId,
      vehicleGameId: request.vehicleGameId,
      requesterName: requester?.gallery?.name ?? requester?.displayName ?? 'Galeri',
      ownerName: owner?.displayName ?? 'Araç sahibi',
      role: request.ownerId === me._id ? ('owner' as const) : ('requester' as const),
      proposed: request.proposed,
      status: request.status,
      expiresAt: request.expiresAt,
      createdAt: request.createdAt,
      listing: {
        title: request.original.title,
        brand: listing.brand,
        model: listing.model,
        price: request.original.price,
        location: request.original.location,
        description: request.original.description,
        inspectionShared: request.original.inspectionShared,
        active: listing.status === 'active',
      },
    };
  },
});

export const respond = mutation({
  args: {
    requestId: v.id('listingEditRequests'),
    decision: v.union(v.literal('approve'), v.literal('reject')),
  },
  returns: statusValidator,
  handler: async (ctx, args) => {
    const owner = await requirePlayer(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request || request.ownerId !== owner._id) throw new Error('Düzenleme isteği bulunamadı.');
    if (request.status !== 'pending') return request.status;
    if (request.expiresAt <= Date.now()) return await resolvePending(ctx, request, 'auto_approved');
    if (args.decision === 'approve') return await resolvePending(ctx, request, 'approved');

    const now = Date.now();
    await ctx.db.patch(request._id, { status: 'rejected', resolvedAt: now });
    await notify(ctx, {
      playerId: request.requesterId,
      listingGameId: request.listingGameId,
      vehicleGameId: request.vehicleGameId,
      type: 'listing_edit_rejected',
      title: 'İlan düzenlemesi reddedildi',
      message: `${owner.displayName}, önerilen ilan değişikliklerini reddetti.`,
      data: { url: `/listing/edit-request/${request._id}` },
    });
    return 'rejected' as const;
  },
});

export const autoApprove = internalMutation({
  args: { requestId: v.id('listingEditRequests') },
  returns: statusValidator,
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request || request.status !== 'pending') return request?.status ?? 'cancelled';
    if (request.expiresAt > Date.now()) return 'pending';
    return await resolvePending(ctx, request, 'auto_approved');
  },
});

// Zamanlanmış tekil işlere ek güvenlik: kaçırılan işler küçük partilerle tamamlanır.
export const processDue = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const due = await ctx.db
      .query('listingEditRequests')
      .withIndex('by_status_and_expiresAt', (q) => q.eq('status', 'pending').lte('expiresAt', Date.now()))
      .take(50);
    for (const request of due) await resolvePending(ctx, request, 'auto_approved');
    return due.length;
  },
});
