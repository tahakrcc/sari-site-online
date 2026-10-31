import { mergedStream, stream } from 'convex-helpers/server/stream';
import type { PaginationOptions } from 'convex/server';
import type { QueryCtx } from '../_generated/server';
import schema from '../schema';
import { boundedMarketPagination } from './marketPagination';

type Filters = {
  brands?: string[]; models?: string[]; category?: string;
  minPrice?: number; maxPrice?: number;
  sort?: 'recommended' | 'newest' | 'oldest' | 'priceLow' | 'priceHigh';
  paginationOpts: PaginationOptions;
};
const unique = (values: string[] | undefined) => [...new Set(values ?? [])].sort();

export async function mergedListingPage(ctx: QueryCtx, args: Filters, locations?: string[]) {
  const brands = unique(args.brands);
  const models = unique(args.models);
  if (brands.length < 2 && models.length < 2) return null;
  // Bound branch head reads as well as streamed rows. Large selections retain
  // the native bounded fallback; never silently drop selected brands/models.
  const count = Math.max(1, brands.length) * Math.max(1, models.length);
  if (count > 16) return null;
  const category = args.category && args.category !== 'all' ? args.category : undefined;
  const { minPrice, maxPrice } = args;
  const sort = args.sort ?? 'recommended';
  const isPriceSort = sort === 'priceLow' || sort === 'priceHigh';
  const priceOrder = sort === 'priceLow' ? 'asc' : 'desc';
  const exactLocation = locations?.length === 1 ? locations[0] : undefined;
  const branches = (brands.length ? brands : [undefined]).flatMap(brand =>
    (models.length ? models : [undefined]).map(model => {
    const priceQuery = category && brand && model
      ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_brand_and_model_and_price', (q) => {
          const range = q.eq('status', 'active').eq('category', category).eq('brand', brand).eq('model', model);
          if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
          if (minPrice !== undefined) return range.gte('price', minPrice);
          if (maxPrice !== undefined) return range.lte('price', maxPrice);
          return range;
        })
      : category && brand
        ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_brand_and_price', (q) => {
            const range = q.eq('status', 'active').eq('category', category).eq('brand', brand);
            if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
            if (minPrice !== undefined) return range.gte('price', minPrice);
            if (maxPrice !== undefined) return range.lte('price', maxPrice);
            return range;
          })
        : category && model
          ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_model_and_price', (q) => {
              const range = q.eq('status', 'active').eq('category', category).eq('model', model);
              if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
              if (minPrice !== undefined) return range.gte('price', minPrice);
              if (maxPrice !== undefined) return range.lte('price', maxPrice);
              return range;
            })
        : brand && model
          ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_brand_and_model_and_price', (q) => {
              const range = q.eq('status', 'active').eq('brand', brand).eq('model', model);
              if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
              if (minPrice !== undefined) return range.gte('price', minPrice);
              if (maxPrice !== undefined) return range.lte('price', maxPrice);
              return range;
            })
          : category
            ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_price', (q) => {
                const range = q.eq('status', 'active').eq('category', category);
                if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                if (minPrice !== undefined) return range.gte('price', minPrice);
                if (maxPrice !== undefined) return range.lte('price', maxPrice);
                return range;
              })
            : brand
              ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_brand_and_price', (q) => {
                  const range = q.eq('status', 'active').eq('brand', brand);
                  if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                  if (minPrice !== undefined) return range.gte('price', minPrice);
                  if (maxPrice !== undefined) return range.lte('price', maxPrice);
                  return range;
                })
              : model
                ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_model_and_price', (q) => {
                    const range = q.eq('status', 'active').eq('model', model);
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                  if (maxPrice !== undefined) return range.lte('price', maxPrice);
                  return range;
                })
                : exactLocation
                  ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_location_and_price', (q) => {
                      const range = q.eq('status', 'active').eq('location', exactLocation);
                      if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                      if (minPrice !== undefined) return range.gte('price', minPrice);
                      if (maxPrice !== undefined) return range.lte('price', maxPrice);
                      return range;
                    })
                : stream(ctx.db, schema).query('listings').withIndex('by_status_price', (q) => {
                    const range = q.eq('status', 'active');
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                    if (maxPrice !== undefined) return range.lte('price', maxPrice);
                    return range;
                  });

    const newestUsesLocationIndex = Boolean(exactLocation && !category && !brand && !model);
    const newestBase = category && brand && model
      ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_brand_and_model_and_publishedAt', (q) =>
          q.eq('status', 'active').eq('category', category).eq('brand', brand).eq('model', model))
      : category && brand
        ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_brand_and_publishedAt', (q) =>
            q.eq('status', 'active').eq('category', category).eq('brand', brand))
        : category && model
          ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_model_and_publishedAt', (q) =>
              q.eq('status', 'active').eq('category', category).eq('model', model))
          : brand && model
            ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_brand_and_model_and_publishedAt', (q) =>
                q.eq('status', 'active').eq('brand', brand).eq('model', model))
            : category
              ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_category_and_publishedAt', (q) =>
                  q.eq('status', 'active').eq('category', category))
              : brand
                ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_brand_and_publishedAt', (q) =>
                    q.eq('status', 'active').eq('brand', brand))
                : model
                  ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_model_and_publishedAt', (q) =>
                      q.eq('status', 'active').eq('model', model))
                  : newestUsesLocationIndex
                    ? stream(ctx.db, schema).query('listings').withIndex('by_status_and_location_and_publishedAt', (q) =>
                        q.eq('status', 'active').eq('location', exactLocation!))
                    : stream(ctx.db, schema).query('listings').withIndex('by_status_and_publishedAt', (q) => q.eq('status', 'active'));


      return isPriceSort ? priceQuery.order(priceOrder) : newestBase.order(sort === 'oldest' ? 'asc' : 'desc');
    }));
  const combined = mergedStream(branches, [isPriceSort ? 'price' : 'publishedAt', '_creationTime', '_id']);
  return combined.filterWith(async listing =>
    (!locations?.length || locations.includes(listing.location))
    && (minPrice === undefined || listing.price >= minPrice)
    && (maxPrice === undefined || listing.price <= maxPrice)
  ).paginate(boundedMarketPagination(args.paginationOpts));
}
