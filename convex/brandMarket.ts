import { readGlobalMarketActivity } from './lib/brandMarketActivity';
import { internalMutation, mutation } from './functions';
import { readSystemMetric } from './lib/shardedMetrics';
import { v } from 'convex/values';
import { query, type MutationCtx } from './_generated/server';
import { internal } from './_generated/api';
import { requirePlayer, assertPlayerCanTrade } from './lib/players';
import { patchPlayerWithMetrics } from './lib/metrics';
import { checkRateLimit } from './lib/rateLimit';
import { metricsDayKey } from './lib/metrics';
import { notify } from './lib/notify';
import { CATALOG_SEED } from './lib/catalogSeed';
import { BRAND_MARKET, clampMarketPrice, tradeQuote, isSafeTradeQuote } from '../shared/brandMarket';
import {
  calculateVehicleMarketSignal,
  GLOBAL_MARKET_ACTIVITY_KEY,
  type BrandActivityPoint,
} from '../shared/brandMarketSignal';
import { brandMarketEventForHour, brandMarketPulseForHour } from '../shared/brandMarketNews';
import { desiredDailyReturn, nextHourlyReturn } from '../shared/brandMarketDynamics';
import { brandStartingPrice } from './lib/brandMarketPrice';
import { brandMarketWindowConfig, sampleBrandMarketCandles } from '../shared/brandMarketDisplay';
import { hasUnlimitedMoney } from '../shared/economyPrivileges';
import { availableBalance } from './lib/balance';
import { BRAND_MARKET_MIN_LEVEL } from '../shared/featureUnlocks';

const HOUR = 60 * 60_000;
const MARKET_TICK_INTERVAL = 5 * 60_000;
const MERGED_BRAND_ALIASES = new Set(['Chevron', 'Beneto']);
const MARKET_TICK_GUARD = MARKET_TICK_INTERVAL - 5_000;
const SIGNAL_REFRESH_INTERVAL = 55 * 60_000;
const CANONICAL_MARKET_BRANDS = [...new Set(CATALOG_SEED.map(model => model.brand))];

function assertBrandMarketUnlocked(player: { level: number }) {
  if (player.level < BRAND_MARKET_MIN_LEVEL) {
    throw new Error(`Borsa Seviye ${BRAND_MARKET_MIN_LEVEL}’te açılır.`);
  }
}

function bootstrapMarketPath(brand: string, currentPrice: number, now: number) {
  const currentHour = Math.floor(now / HOUR) * HOUR;
  const reverse: number[] = [currentPrice];
  let value = currentPrice;
  for (let offset = 0; offset < 23; offset++) {
    const pulse = brandMarketPulseForHour(brand, currentHour - offset * HOUR)
      * BRAND_MARKET.maxAmbientHourlyMove;
    value = Math.max(1, Math.round(value / (1 + pulse) * 100) / 100);
    reverse.push(value);
  }
  const history = reverse.reverse();
  return { history, previousClose: history[0] ?? currentPrice };
}

export const board = query({
  args: { includeNews: v.optional(v.boolean()) }, returns: v.any(),
  handler: async (ctx, { includeNews }) => {
    const player = await requirePlayer(ctx);
    assertBrandMarketUnlocked(player);
    const [markets, news, positions, watchlist] = await Promise.all([
      ctx.db.query('brandMarkets').withIndex('by_brand').take(80),
      includeNews === false ? [] : ctx.db.query('brandMarketNews').withIndex('by_createdAt').order('desc').take(30),
      ctx.db.query('brandPositions').withIndex('by_player', q => q.eq('playerId', player._id)).take(80),
      ctx.db.query('brandWatchlists').withIndex('by_player', q => q.eq('playerId', player._id)).take(80),
    ]);
    const owned = new Map(positions.map(row => [row.brand, row]));
    const watched = new Map(watchlist.map(row => [row.brand, row]));
    return {
      markets: markets.map(row => ({ brand: row.brand, price: row.price, previousClose: row.previousClose,
        changePercent: (row.price - row.previousClose) / row.previousClose * 100,
        quantity: owned.get(row.brand)?.quantity ?? 0,
        costBasis: owned.get(row.brand)?.costBasis ?? 0,
        favorite: watched.get(row.brand)?.favorite ?? false,
        alertsEnabled: watched.get(row.brand)?.alertsEnabled ?? false,
        alertTargetPrice: watched.get(row.brand)?.alertTargetPrice ?? null,
        volume: row.totalVolume,
        history: row.formulaVersion === BRAND_MARKET.formulaVersion ? row.history : [row.price],
        updatedAt: row.updatedAt })),
      news: news.filter(row => row.formulaVersion === BRAND_MARKET.formulaVersion).slice(0, 8)
        .map(row => ({ id: row._id, brand: row.brand, title: row.title, summary: row.summary,
        direction: row.direction, createdAt: row.createdAt })),
      availableBalance: availableBalance(player),
    };
  },
});

export const detail = query({
  args: {
    brand: v.string(),
    window: v.optional(v.union(v.literal('1h'), v.literal('1d'), v.literal('3d'))),
  }, returns: v.any(),
  handler: async (ctx, { brand, window = '1d' }) => {
    const player = await requirePlayer(ctx);
    assertBrandMarketUnlocked(player);
    const market = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
    if (!market) return null;
    const windowConfig = brandMarketWindowConfig(window);
    const candleCutoff = Date.now() - windowConfig.durationMs;
    const [candles, news, position, trades, watch] = await Promise.all([
      ctx.db.query('brandMarketCandles').withIndex('by_brand_at', q => q.eq('brand', brand).gte('at', candleCutoff)).order('desc').take(windowConfig.readLimit),
      ctx.db.query('brandMarketNews').withIndex('by_brand_createdAt', q => q.eq('brand', brand)).order('desc').take(20),
      ctx.db.query('brandPositions').withIndex('by_player_brand', q => q.eq('playerId', player._id).eq('brand', brand)).unique(),
      ctx.db.query('brandTrades').withIndex('by_player_brand_createdAt', q => q.eq('playerId', player._id).eq('brand', brand)).order('desc').take(8),
      ctx.db.query('brandWatchlists').withIndex('by_player_brand', q => q.eq('playerId', player._id).eq('brand', brand)).unique(),
    ]);
    return {
      brand, price: market.price, previousClose: market.previousClose,
      changePercent: (market.price - market.previousClose) / market.previousClose * 100,
      updatedAt: market.updatedAt, volume: market.totalVolume,
      candles: sampleBrandMarketCandles(
        candles.filter(row => row.formulaVersion === BRAND_MARKET.formulaVersion
          && row.price >= market.price * 0.5 && row.price <= market.price * 1.5)
          .reverse().map(row => ({ at: row.at, price: row.price, volume: row.volume })),
      ),
      chartWindow: window,
      news: news.filter(row => row.formulaVersion === BRAND_MARKET.formulaVersion).slice(0, 6)
        .map(row => ({ id: row._id, title: row.title, summary: row.summary, direction: row.direction, createdAt: row.createdAt })),
      position: position ? { quantity: position.quantity, costBasis: position.costBasis } : null,
      favorite: watch?.favorite ?? false, alertsEnabled: watch?.alertsEnabled ?? false,
      alertTargetPrice: watch?.alertTargetPrice ?? null,
      trades: trades.map(row => ({ id: row._id, side: row.side, quantity: row.quantity,
        unitPrice: row.unitPrice, net: row.net, createdAt: row.createdAt })),
      availableBalance: availableBalance(player),
    };
  },
});

export const setWatch = mutation({
  args: { brand: v.string(), favorite: v.boolean(), alertsEnabled: v.boolean(), targetPrice: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    assertBrandMarketUnlocked(player);
    if (MERGED_BRAND_ALIASES.has(args.brand)) throw new Error('Bu marka birleşti. Güncel marka adını seç.');
    await checkRateLimit(ctx, player._id, 'brand_market_watch', 30, 60_000);
    const market = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', args.brand)).unique();
    if (!market) throw new Error('Marka piyasası bulunamadı.');
    const existing = await ctx.db.query('brandWatchlists').withIndex('by_player_brand', q => q.eq('playerId', player._id).eq('brand', args.brand)).unique();
    const targetPrice = args.targetPrice ?? existing?.alertTargetPrice;
    if (args.alertsEnabled && (!targetPrice || !Number.isFinite(targetPrice) || targetPrice <= 0)) {
      throw new Error('Bildirim için geçerli bir hedef fiyat gir.');
    }
    if (args.alertsEnabled && Math.abs(targetPrice! - market.price) < 0.005) {
      throw new Error('Hedef fiyat güncel fiyattan farklı olmalı.');
    }
    const alertDirection = args.alertsEnabled ? (targetPrice! > market.price ? 'up' as const : 'down' as const) : undefined;
    if (!args.favorite && !args.alertsEnabled) {
      if (existing) await ctx.db.delete(existing._id);
    } else if (existing) {
      await ctx.db.patch(existing._id, { favorite: args.favorite, alertsEnabled: args.alertsEnabled,
        alertTargetPrice: args.alertsEnabled ? targetPrice : undefined,
        alertDirection, alertTriggeredAt: undefined, updatedAt: Date.now() });
    } else {
      await ctx.db.insert('brandWatchlists', { playerId: player._id, brand: args.brand,
        favorite: args.favorite, alertsEnabled: args.alertsEnabled,
        alertTargetPrice: args.alertsEnabled ? targetPrice : undefined,
        alertDirection, updatedAt: Date.now() });
    }
    return null;
  },
});

// İlk ziyaretin boş görünmesini engeller; içerik gerçek katalog markalarından
// küçük sayfalarda oluşturulur. Eş zamanlı çağrılar benzersiz marka indeksinde
// aynı belgeye bakar; Convex transaction tekrarları güvenlidir.
export const ensureReady = mutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    assertBrandMarketUnlocked(player);
    // Compatibility for older clients. Maintenance belongs to cron jobs,
    // not each player's screen mount; failures are retried by the next cron.
    return null;
  },
});

export const syncBrands = internalMutation({
  args: { cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const now = Date.now();
    // Statik oyun kataloğundaki 45 ana marka, yönetici kataloğu kısmen içe
    // aktarılmış olsa bile borsada eksiksiz görünür. Var olan fiyatlar,
    // pozisyonlar ve takip ayarları korunur.
    if (!cursor) {
      for (const brand of CANONICAL_MARKET_BRANDS) {
        const existing = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
        if (existing) continue;
        const startingPrice = brandStartingPrice(brand);
        const bootstrap = bootstrapMarketPath(brand, startingPrice, now);
        await ctx.db.insert('brandMarkets', { brand, price: startingPrice,
          previousClose: bootstrap.previousClose, dayKey: metricsDayKey(now), totalVolume: 0,
          lastCandledVolume: 0, history: bootstrap.history, lastTickAt: now, updatedAt: now,
          formulaVersion: BRAND_MARKET.formulaVersion, marketSignal: 0, lastSignalAt: 0,
          dataConfidence: 0, vehicleVolume24h: 0 });
        await ctx.db.insert('brandMarketCandles', { brand, at: now, price: startingPrice, volume: 0,
          formulaVersion: BRAND_MARKET.formulaVersion });
      }
    }
    const page = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').paginate({ cursor: cursor ?? null, numItems: 40 });
    for (const model of page.page) {
      const existing = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', model.brand)).unique();
      if (existing) continue;
      const startingPrice = brandStartingPrice(model.brand);
      const bootstrap = bootstrapMarketPath(model.brand, startingPrice, now);
      await ctx.db.insert('brandMarkets', { brand: model.brand, price: startingPrice,
        previousClose: bootstrap.previousClose, dayKey: metricsDayKey(now), totalVolume: 0,
        lastCandledVolume: 0, history: bootstrap.history, lastTickAt: now, updatedAt: now,
        formulaVersion: BRAND_MARKET.formulaVersion, marketSignal: 0, lastSignalAt: 0,
        dataConfidence: 0, vehicleVolume24h: 0 });
      await ctx.db.insert('brandMarketCandles', { brand: model.brand, at: now, price: startingPrice, volume: 0,
        formulaVersion: BRAND_MARKET.formulaVersion });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.syncBrands, { cursor: page.continueCursor });
    return null;
  },
});

export const trade = mutation({
  args: { brand: v.string(), side: v.union(v.literal('buy'), v.literal('sell')), quantity: v.number(), expectedPrice: v.number() },
  returns: v.object({ unitPrice: v.number(), net: v.number(), fee: v.number(), quantity: v.number() }),
  handler: async (ctx, { brand, side, quantity, expectedPrice }) => {
    const player = await requirePlayer(ctx);
    assertBrandMarketUnlocked(player);
    assertPlayerCanTrade(player);
    if (MERGED_BRAND_ALIASES.has(brand)) throw new Error('Bu marka birleşti. Güncel marka adını seç.');
    await checkRateLimit(ctx, player._id, 'brand_market_trade', 10, 60_000);
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Adet pozitif bir tam sayı olmalı.');
    const market = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
    if (!market) throw new Error('Marka piyasası bulunamadı.');
    if (market.price !== expectedPrice) throw new Error('Fiyat değişti. Güncel tutarı görüp yeniden onayla.');
    const now = Date.now();
    const today = metricsDayKey(now);
    const previousClose = market.dayKey === today ? market.previousClose : market.price;
    const quote = tradeQuote(market.price, side, quantity);
    if (!isSafeTradeQuote(quote)) throw new Error('Tutar güvenli hesaplama aralığını aşıyor.');
    const position = await ctx.db.query('brandPositions').withIndex('by_player_brand', q => q.eq('playerId', player._id).eq('brand', brand)).unique();
    if (side === 'buy') {
      if (availableBalance(player) < quote.net) throw new Error('Kullanılabilir bakiye yetersiz.');
      if (!Number.isSafeInteger((position?.quantity ?? 0) + quantity) || !Number.isSafeInteger((position?.costBasis ?? 0) + quote.net)) throw new Error('Portföy güvenli hesaplama aralığını aşıyor.');
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance - quote.net });
      if (position) await ctx.db.patch(position._id, { quantity: position.quantity + quantity, costBasis: position.costBasis + quote.net, updatedAt: now });
      else await ctx.db.insert('brandPositions', { playerId: player._id, brand, quantity, costBasis: quote.net, updatedAt: now });
    } else {
      if (!position || position.quantity < quantity) throw new Error('Satılacak yeterli payın yok.');
      if (!hasUnlimitedMoney(player) && !Number.isSafeInteger(player.balance + quote.net)) throw new Error('Bakiye güvenli hesaplama aralığını aşıyor.');
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance + quote.net });
      if (position.quantity === quantity) await ctx.db.delete(position._id);
      else await ctx.db.patch(position._id, { quantity: position.quantity - quantity,
        costBasis: Math.round(position.costBasis * ((position.quantity - quantity) / position.quantity)), updatedAt: now });
    }
    // Pay emirleri endeksi belirlemez. Endeks yalnızca gerçekleşen araç
    // satışlarından ve aktif ilan arzından hesaplanır.
    await ctx.db.patch(market._id, { previousClose, dayKey: today,
      totalVolume: market.totalVolume + quote.gross, updatedAt: now });
    await ctx.db.insert('brandTrades', { playerId: player._id, brand, side, quantity,
      unitPrice: quote.unitPrice, gross: quote.gross, fee: quote.fee, net: quote.net, createdAt: now });
    return { unitPrice: quote.unitPrice, net: quote.net, fee: quote.fee, quantity };
  },
});

const oldNews = (now: number) => now - 30 * 24 * HOUR;
const oldCandle = (now: number) => now - 7 * 24 * HOUR;
const oldActivity = (now: number) => now - 8 * 24 * HOUR;

async function tickOne(ctx: MutationCtx, brand: string, now: number, globalPoints: BrandActivityPoint[], globalActiveListings: number) {
  const market = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
  if (!market) return;
  const dayKey = metricsDayKey(now);
  const migrating = market.formulaVersion !== BRAND_MARKET.formulaVersion;
  if (!migrating && now - market.lastTickAt < MARKET_TICK_GUARD) return;

  // Sürüm geçişi yalnızca kaydı işaretleyip bir saat bekletmez. Eski grafiği
  // temizler, portföy fiyatını korur ve yeni motorun ilk hareketini aynı turda
  // hesaplar. Böylece ekranda eski %0-%1 değerleri kalmaz.
  const bootstrap = migrating ? bootstrapMarketPath(brand, market.price, now) : null;
  const previousClose = migrating
    ? bootstrap!.previousClose
    : dayKey === market.dayKey ? market.previousClose : market.price;
  const baseHistory = bootstrap?.history ?? market.history;

  // Beş dakikalık fiyat turlarında ağır satış/ilan tablolarını tekrar okumayız.
  // Araç piyasası sinyali saatte bir yenilenir; aradaki turlar son güvenilir
  // sinyali kullanır. Bu, canlılığı artırırken sunucu okuma yükünü sınırlı tutar.
  const refreshSignal = migrating || !market.lastSignalAt
    || now - market.lastSignalAt >= SIGNAL_REFRESH_INTERVAL;
  let brandPoints: BrandActivityPoint[] = [];
  let smoothedSignal = migrating ? 0 : (market.marketSignal ?? 0);
  let pricingSignal = smoothedSignal;
  let dataConfidence = migrating ? 0 : (market.dataConfidence ?? 0);
  let vehicleVolume24h = migrating ? 0 : (market.vehicleVolume24h ?? 0);
  if (refreshSignal) {
    const [freshBrandPoints, listingRows] = await Promise.all([
      ctx.db.query('brandMarketActivityBuckets').withIndex('by_brand_bucketAt', q => q.eq('brand', brand).gte('bucketAt', now - 7 * 24 * HOUR)).take(180),
      ctx.db.query('marketAggregations').withIndex('by_brand', q => q.eq('brand', brand)).take(80),
    ]);
    brandPoints = freshBrandPoints;
    const signal = calculateVehicleMarketSignal({
      brandPoints,
      globalPoints,
      brandActiveListings: listingRows.reduce((total, row) => total + row.count, 0),
      globalActiveListings,
      now,
    });
    const previousSignal = migrating ? 0 : (market.marketSignal ?? 0);
    smoothedSignal = Math.max(-1, Math.min(1, previousSignal * 0.65 + signal.signal * 0.35));
    // Yeni gerçekleşen araç hareketi fiyatı aynı turda etkiler. Takip eden
    // beş dakikalık turlar daha sakin, yumuşatılmış sinyalle devam eder.
    pricingSignal = signal.signal;
    dataConfidence = signal.confidence;
    vehicleVolume24h = signal.vehicleVolume24h;
  }
  const dayStart = new Date(`${dayKey}T00:00:00+03:00`).getTime();
  const recentNewsRows = await ctx.db.query('brandMarketNews').withIndex('by_brand_createdAt', q => q.eq('brand', brand).gte('createdAt', dayStart)).take(10);
  const recentNews = recentNewsRows.find(row => row.formulaVersion === BRAND_MARKET.formulaVersion);
  const event = recentNews ? null : brandMarketEventForHour(brand, Math.floor(now / HOUR) * HOUR);
  const activeNews = event ?? recentNews;
  const newsReturn = activeNews ? (activeNews.direction === 'up' ? activeNews.impactBps : -activeNews.impactBps) / 10_000 : 0;
  const pulse = brandMarketPulseForHour(brand, Math.floor(now / HOUR) * HOUR);
  const desiredReturn = desiredDailyReturn({ brand, dayKey, now,
    marketSignal: pricingSignal, newsReturn, intradayPulse: pulse });
  // Normal beş dakikalık turlar ±%0,2 ilerler. Eski formülden geçişte yalnızca bir kez
  // ±%4 yakalama payı verilir; günlük ±%10 sınırı yine clampMarketPrice'tadır.
  const tickReturn = nextHourlyReturn(market.price, previousClose, desiredReturn, migrating ? 0.04 : 0.002);
  const price = clampMarketPrice(market.price * (1 + tickReturn), previousClose);
  const oldMove = (market.price - previousClose) / previousClose;
  const newMove = (price - previousClose) / previousClose;
  const currentHour = Math.floor(now / HOUR) * HOUR;
  const volume = brandPoints.filter(point => point.bucketAt >= currentHour - HOUR)
    .reduce((total, point) => total + point.grossSales, 0);
  await ctx.db.patch(market._id, { price, previousClose, dayKey, lastTickAt: now,
    lastCandledVolume: market.totalVolume, history: [...baseHistory.slice(-23), price],
    formulaVersion: BRAND_MARKET.formulaVersion, marketSignal: smoothedSignal,
    lastSignalAt: refreshSignal ? now : market.lastSignalAt,
    dataConfidence, vehicleVolume24h, updatedAt: now });
  await ctx.db.insert('brandMarketCandles', { brand, at: now, price, volume,
    formulaVersion: BRAND_MARKET.formulaVersion });
  if (price !== market.price) {
    await ctx.scheduler.runAfter(0, internal.brandMarket.notifyPriceTargets, {
      brand, oldPrice: market.price, newPrice: price, cursor: undefined,
    });
  }
  if (event) {
    await ctx.db.insert('brandMarketNews', { brand, title: event.title, summary: event.summary,
      direction: event.direction, impactBps: event.impactBps, createdAt: now, formulaVersion: BRAND_MARKET.formulaVersion });
    await ctx.scheduler.runAfter(0, internal.brandMarket.notifyWatchers, {
      brand, title: `${brand}: ${event.title}`, message: event.summary,
    });
  } else if (Math.abs(oldMove) < 0.05 && Math.abs(newMove) >= 0.05) {
    await ctx.scheduler.runAfter(0, internal.brandMarket.notifyWatchers, {
      brand, title: `${brand} endeksinde güçlü hareket`,
      message: `Günlük değişim ${(newMove * 100).toFixed(2).replace('.', ',')}%. Piyasayı incele.`,
    });
  }
  const staleCandles = await ctx.db.query('brandMarketCandles').withIndex('by_brand_at', q => q.eq('brand', brand).lt('at', oldCandle(now))).take(3);
  for (const row of staleCandles) await ctx.db.delete(row._id);
  const staleNews = await ctx.db.query('brandMarketNews').withIndex('by_brand_createdAt', q => q.eq('brand', brand).lt('createdAt', oldNews(now))).take(3);
  for (const row of staleNews) await ctx.db.delete(row._id);
  const staleActivity = await ctx.db.query('brandMarketActivityBuckets').withIndex('by_brand_bucketAt', q => q.eq('brand', brand).lt('bucketAt', oldActivity(now))).take(3);
  for (const row of staleActivity) await ctx.db.delete(row._id);
}

// Yalnızca zili açan oyunculara; sayfalama büyük takipçi kümelerini tek
// transaction'a yüklemez. Gerçek cihaz push'u kayıtlıysa notify gönderir.
export const notifyWatchers = internalMutation({
  args: { brand: v.string(), title: v.string(), message: v.string(), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('brandWatchlists').withIndex('by_brand', q => q.eq('brand', args.brand))
      .paginate({ cursor: args.cursor ?? null, numItems: 20 });
    for (const row of page.page) if (row.alertsEnabled) {
      const player = await ctx.db.get(row.playerId);
      if (player && player.accountStatus !== 'deleted' && player.accountStatus !== 'deletion_pending') {
        await notify(ctx, { playerId: row.playerId, type: 'brand_market', title: args.title,
          message: args.message, data: { url: `/market/${encodeURIComponent(args.brand)}` } });
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.notifyWatchers, {
      brand: args.brand, title: args.title, message: args.message, cursor: page.continueCursor,
    });
    return null;
  },
});

export const notifyPriceTargets = internalMutation({
  args: { brand: v.string(), oldPrice: v.number(), newPrice: v.number(), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('brandWatchlists').withIndex('by_brand', q => q.eq('brand', args.brand))
      .paginate({ cursor: args.cursor ?? null, numItems: 20 });
    const now = Date.now();
    for (const row of page.page) {
      const target = row.alertTargetPrice;
      const crossed = row.alertsEnabled && target !== undefined && (
        (row.alertDirection === 'up' && args.oldPrice < target && args.newPrice >= target)
        || (row.alertDirection === 'down' && args.oldPrice > target && args.newPrice <= target)
      );
      if (!crossed) continue;
      const player = await ctx.db.get(row.playerId);
      if (player && player.accountStatus !== 'deleted' && player.accountStatus !== 'deletion_pending') {
        await notify(ctx, { playerId: row.playerId, type: 'brand_market_target',
          title: `${args.brand} hedef fiyata ulaştı`,
          message: `Endeks ${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(args.newPrice)} ₺ oldu. Hedefin ${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(target)} ₺ idi.`,
          data: { url: `/market/${encodeURIComponent(args.brand)}` }, now });
      }
      await ctx.db.patch(row._id, { alertsEnabled: false, alertTriggeredAt: now, updatedAt: now });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.notifyPriceTargets, {
      ...args, cursor: page.continueCursor,
    });
    return null;
  },
});

export const tick = internalMutation({
  args: { cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query('brandMarkets').withIndex('by_brand').paginate({ cursor: cursor ?? null, numItems: 15 });
    const now = Date.now();
    const [globalPoints, systemMetrics] = await Promise.all([
      readGlobalMarketActivity(ctx, now),
      readSystemMetric(ctx, 'activeListings'),
    ]);
    for (const market of page.page) await tickOne(ctx, market.brand, now, globalPoints, systemMetrics);
    if (!cursor) {
      const staleGlobal = await ctx.db.query('brandMarketActivityBuckets').withIndex('by_brand_bucketAt', q => q.eq('brand', GLOBAL_MARKET_ACTIVITY_KEY).lt('bucketAt', oldActivity(now))).take(128);
      for (const row of staleGlobal) await ctx.db.delete(row._id);
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.tick, { cursor: page.continueCursor });
    return null;
  },
});

// İlk sürümde tüm endeksler 1.000'den açılmıştı. Henüz işlem görmemiş
// piyasaları katalog değerlerine göre yeniden tabanlar; oyuncu işlemi bulunan
// bir piyasaya dokunmaz.
export const rebaseStartingPrices = internalMutation({
  args: { cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query('brandMarkets').withIndex('by_brand').paginate({ cursor: cursor ?? null, numItems: 10 });
    const now = Date.now();
    for (const market of page.page) {
      if (market.totalVolume !== 0) continue;
      const oldBase = market.history[0] || BRAND_MARKET.startingPrice;
      const target = brandStartingPrice(market.brand);
      const ratio = target / oldBase;
      if (Math.abs(ratio - 1) < 0.000001) continue;
      const scale = (value: number) => Math.round(value * ratio * 100) / 100;
      await ctx.db.patch(market._id, {
        price: scale(market.price),
        previousClose: scale(market.previousClose),
        history: market.history.map(scale),
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.brandMarket.rebaseCandles, {
        brand: market.brand,
        ratio,
        cursor: undefined,
      });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.rebaseStartingPrices, { cursor: page.continueCursor });
    return null;
  },
});

export const rebaseCandles = internalMutation({
  args: { brand: v.string(), ratio: v.number(), cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { brand, ratio, cursor }) => {
    const page = await ctx.db.query('brandMarketCandles').withIndex('by_brand_at', q => q.eq('brand', brand))
      .paginate({ cursor: cursor ?? null, numItems: 40 });
    for (const candle of page.page) {
      await ctx.db.patch(candle._id, { price: Math.round(candle.price * ratio * 100) / 100 });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.brandMarket.rebaseCandles, {
      brand,
      ratio,
      cursor: page.continueCursor,
    });
    return null;
  },
});
