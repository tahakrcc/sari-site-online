import type { MutationCtx } from '../_generated/server';
import { vehicleMarketFactor } from '../../shared/brandMarket';
import { brandStartingPrice } from './brandMarketPrice';

// Pazardaki işlem ve haberler yalnızca bundan sonra oluşturulacak sistem
// araçlarının referans değerini hafifçe etkiler. Oyuncu ilanı değişmez.
export async function adjustedSystemVehicleValue(ctx: MutationCtx, brand: string, baseValue: number) {
  const market = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
  return Math.max(1, Math.round(baseValue * (market ? vehicleMarketFactor(market.price, brandStartingPrice(brand)) : 1)));
}
