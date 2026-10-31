import { v } from 'convex/values';
import { query } from './_generated/server';
import { blockedPlayerIds } from './lib/blocks';
import { currentPlayer } from './lib/players';
import type { Doc } from './_generated/dataModel';

const card = v.object({
  id: v.string(),
  brand: v.string(),
  model: v.string(),
  price: v.number(),
  sellerType: v.union(v.literal('player'), v.literal('system')),
  photoUrl: v.optional(v.string()),
  model3d: v.optional(v.string()),
  categoryLabel: v.optional(v.string()),
});

type Candidate = Doc<'listings'>;

function hash(value: string): number {
  let result = 2166136261;
  for (let i = 0; i < value.length; i += 1) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return (result >>> 0) / 4294967296;
}

export function selectSimilarListings(source: Candidate, candidates: Candidate[], rotation: number): Candidate[] {
  const seen = new Set<string>();
  const eligible = candidates.filter((row) => {
    if (row.gameId === source.gameId || row.status !== 'active' || seen.has(row.gameId)) return false;
    seen.add(row.gameId);
    return true;
  });
  const rank = (row: Candidate) => {
    const modelMatch = row.brand === source.brand && row.model === source.model;
    const brandMatch = row.brand === source.brand;
    const categoryMatch = row.category === source.category;
    const distance = Math.abs(Math.log(Math.max(row.price, 1) / Math.max(source.price, 1)));
    return distance * 2.5
      - (modelMatch ? 3.5 : brandMatch ? 1.5 : 0)
      - (categoryMatch ? 0.35 : 0)
      + hash(`${source.gameId}:${row.gameId}:${rotation}`) * 0.3;
  };
  const byRank = (a: Candidate, b: Candidate) => rank(a) - rank(b) || a.gameId.localeCompare(b.gameId);
  const players = eligible.filter((row) => row.sellerType === 'player').sort(byRank).slice(0, 5);
  const system = eligible.filter((row) => row.sellerType === 'system').sort(byRank).slice(0, 2);
  return [...players, ...system].sort(byRank);
}

/** Bounded, indexed candidate reads; returns only the seven fields needed by the strip. */
export const forListing = query({
  args: { gameId: v.string(), rotation: v.number() },
  returns: v.array(card),
  handler: async (ctx, { gameId, rotation }) => {
    const source = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique();
    if (!source) return [];
    const viewer = await currentPlayer(ctx);
    if (viewer && source.sellerType === 'player' &&
      (await blockedPlayerIds(ctx, viewer._id, [source.sellerId])).has(source.sellerId)) return [];

    const price = Math.max(source.price, 0);
    const category = source.category;
    const around = (sellerType: 'player' | 'system', direction: 'asc' | 'desc') => ctx.db
      .query('listings')
      .withIndex('by_status_sellerType_category_price', (q) => direction === 'asc'
        ? q.eq('status', 'active').eq('sellerType', sellerType).eq('category', category).gte('price', price)
        : q.eq('status', 'active').eq('sellerType', sellerType).eq('category', category).lte('price', price))
      .order(direction).take(16);
    const nearby = (sellerType: 'player' | 'system', direction: 'asc' | 'desc') => ctx.db
      .query('listings')
      .withIndex('by_status_sellerType_price', (q) => direction === 'asc'
        ? q.eq('status', 'active').eq('sellerType', sellerType).gte('price', price)
        : q.eq('status', 'active').eq('sellerType', sellerType).lte('price', price))
      .order(direction).take(16);
    const exact = (direction: 'asc' | 'desc') => ctx.db.query('listings')
      .withIndex('by_status_and_brand_and_model_and_price', (q) => direction === 'asc'
        ? q.eq('status', 'active').eq('brand', source.brand).eq('model', source.model).gte('price', price)
        : q.eq('status', 'active').eq('brand', source.brand).eq('model', source.model).lte('price', price))
      .order(direction).take(8);
    const batches = await Promise.all([
      around('player', 'asc'), around('player', 'desc'),
      around('system', 'asc'), around('system', 'desc'),
      nearby('player', 'asc'), nearby('player', 'desc'),
      nearby('system', 'asc'), nearby('system', 'desc'),
      exact('asc'), exact('desc'),
    ]);
    const candidates = batches.flat();
    const blocked = viewer
      ? await blockedPlayerIds(ctx, viewer._id, candidates.filter((row) => row.sellerType === 'player').map((row) => row.sellerId))
      : new Set<string>();
    const selected = selectSimilarListings(source, candidates.filter((row) => !blocked.has(row.sellerId)), Math.trunc(rotation));
    return Promise.all(selected.map(async (row) => {
      // Keep the cover in sync with listings.get: stale listing media can
      // resolve to null while the detail screen falls back to catalog photos.
      const listingUrls = await Promise.all((row.mediaStorageIds ?? []).map((id) => ctx.storage.getUrl(id)));
      let photoUrl = listingUrls.find((url): url is string => Boolean(url));
      if (!photoUrl && row.model3d) {
        const catalog = await ctx.db.query('vehicleCatalog')
          .withIndex('by_model3d', (q) => q.eq('model3d', row.model3d!)).first();
        if (catalog?.photos?.length) {
          const catalogUrls = await Promise.all(catalog.photos.map((id) => ctx.storage.getUrl(id)));
          photoUrl = catalogUrls.find((url): url is string => Boolean(url));
        }
      }
      return {
        id: row.gameId,
        brand: row.brand,
        model: row.model,
        price: row.price,
        sellerType: row.sellerType,
        ...(photoUrl ? { photoUrl } : {}),
        ...(row.model3d ? { model3d: row.model3d } : {}),
        ...(row.categoryLabel ? { categoryLabel: row.categoryLabel } : {}),
      };
    }));
  },
});
