import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { calendarWeekWindow } from './lib/calendar';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { WEEKLY_MISSION_CASH_BUDGET, WEEKLY_MISSION_XP_BUDGET } from '../shared/economyConfig';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';
import { weeklyMetricsBackfillCompleted, weeklySpecialWindow } from './lib/weeklyMissionMetrics';
import { adjustPromotionBalance, insertNotification } from './lib/commonCounters';
import { recordBattlePassActivity } from './lib/battlePass';
import { BP_ACTIVITY_XP } from '../shared/battlePass';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

type MissionMetric = 'sell' | 'buy' | 'trade' | 'volume' | 'limitedTrade' | 'limitedBuy' | 'limitedSell';
type Mission = {
  id: string;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  cash: number;
  xp: number;
  special?: boolean;
  availableFrom?: number;
  expiresAt?: number;
  promotionHours?: number;
};
export type WeeklyMissionDifficulty = 'starter' | 'developing' | 'experienced' | 'expert';

// Bu haftadan önce tamamlanan işlemler kullanıldığı için oyuncunun görevi hafta
// ortasında değişmez. Yeni oyuncu basit hedeflerle başlar; piyasa deneyimi arttıkça
// yeni ve daha zor görev kademeleri açılır.
const DIFFICULTY_THRESHOLDS: { tier: WeeklyMissionDifficulty; minTrades: number; label: string }[] = [
  { tier: 'expert', minTrades: 40, label: 'Uzman' },
  { tier: 'experienced', minTrades: 15, label: 'Deneyimli' },
  { tier: 'developing', minTrades: 5, label: 'Gelişen' },
  { tier: 'starter', minTrades: 0, label: 'Başlangıç' },
];

// Her kademe dört görev yuvasından oluşur. Her yuvada üç haftalık varyant vardır;
// weekKey aynı hafta aynı varyantı, sonraki hafta ise sıradaki varyantı seçer.
const MISSION_POOLS: Record<WeeklyMissionDifficulty, Mission[][]> = {
  starter: [
    [
      { id: 'starter-buy-first', title: 'İlk Alışveriş', description: 'Bu hafta 1 araç satın al.', metric: 'buy', target: 1, cash: 80_000, xp: 80 },
      { id: 'starter-buy-discovery', title: 'Piyasayı Keşfet', description: 'Bu hafta 1 araç satın al.', metric: 'buy', target: 1, cash: 90_000, xp: 90 },
      { id: 'starter-buy-pair', title: 'Küçük Koleksiyon', description: 'Bu hafta 2 araç satın al.', metric: 'buy', target: 2, cash: 130_000, xp: 120 },
    ],
    [
      { id: 'starter-sell-first', title: 'İlk Satış', description: 'Bu hafta 1 araç sat.', metric: 'sell', target: 1, cash: 100_000, xp: 100 },
      { id: 'starter-sell-showcase', title: 'Vitrini Hareketlendir', description: 'Bu hafta 1 araç sat.', metric: 'sell', target: 1, cash: 110_000, xp: 110 },
      { id: 'starter-sell-pair', title: 'Satışa Alış', description: 'Bu hafta 2 araç sat.', metric: 'sell', target: 2, cash: 150_000, xp: 140 },
    ],
    [
      { id: 'starter-trade-warmup', title: 'Piyasaya Isın', description: 'Bu hafta toplam 2 alım veya satış yap.', metric: 'trade', target: 2, cash: 100_000, xp: 100 },
      { id: 'starter-trade-rhythm', title: 'İşlem Ritmi', description: 'Bu hafta toplam 3 alım veya satış yap.', metric: 'trade', target: 3, cash: 140_000, xp: 130 },
      { id: 'starter-trade-step', title: 'İlk Adımlar', description: 'Bu hafta toplam 2 alım veya satış yap.', metric: 'trade', target: 2, cash: 110_000, xp: 110 },
    ],
    [
      { id: 'starter-volume-500k', title: 'Küçük Ciro', description: 'Bu hafta 500.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 500_000, cash: 100_000, xp: 100 },
      { id: 'starter-volume-750k', title: 'İlk Ciro', description: 'Bu hafta 750.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 750_000, cash: 120_000, xp: 120 },
      { id: 'starter-volume-1m', title: 'Milyona İlk Adım', description: 'Bu hafta 1.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 1_000_000, cash: 150_000, xp: 140 },
    ],
  ],
  developing: [
    [
      { id: 'developing-buy-2', title: 'Fırsatçı', description: 'Bu hafta 2 araç satın al.', metric: 'buy', target: 2, cash: 180_000, xp: 160 },
      { id: 'developing-buy-3', title: 'Stok Hazırlığı', description: 'Bu hafta 3 araç satın al.', metric: 'buy', target: 3, cash: 230_000, xp: 210 },
      { id: 'developing-buy-hunt', title: 'Araç Avı', description: 'Bu hafta 2 araç satın al.', metric: 'buy', target: 2, cash: 190_000, xp: 180 },
    ],
    [
      { id: 'developing-sell-2', title: 'Hızlı Satıcı', description: 'Bu hafta 2 araç sat.', metric: 'sell', target: 2, cash: 220_000, xp: 200 },
      { id: 'developing-sell-3', title: 'Satış Serisi', description: 'Bu hafta 3 araç sat.', metric: 'sell', target: 3, cash: 280_000, xp: 250 },
      { id: 'developing-sell-flow', title: 'Vitrin Akışı', description: 'Bu hafta 2 araç sat.', metric: 'sell', target: 2, cash: 230_000, xp: 210 },
    ],
    [
      { id: 'developing-trade-4', title: 'Pazar Turu', description: 'Bu hafta toplam 4 alım veya satış yap.', metric: 'trade', target: 4, cash: 220_000, xp: 260 },
      { id: 'developing-trade-5', title: 'Pazar Mesaisi', description: 'Bu hafta toplam 5 alım veya satış yap.', metric: 'trade', target: 5, cash: 260_000, xp: 240 },
      { id: 'developing-buy-3-alt', title: 'Stok Takviyesi', description: 'Bu hafta 3 araç satın al.', metric: 'buy', target: 3, cash: 240_000, xp: 280 },
    ],
    [
      { id: 'developing-volume-2500k', title: 'Büyüyen Pazar', description: 'Bu hafta 2.500.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 2_500_000, cash: 270_000, xp: 270 },
      { id: 'developing-volume-3m', title: 'Piyasa Hareketi', description: 'Bu hafta 3.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 3_000_000, cash: 300_000, xp: 300 },
      { id: 'developing-volume-3500k', title: 'İşlem Hacmi', description: 'Bu hafta 3.500.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 3_500_000, cash: 340_000, xp: 330 },
    ],
  ],
  experienced: [
    [
      { id: 'experienced-buy-3', title: 'Koleksiyoncu', description: 'Bu hafta 3 araç satın al.', metric: 'buy', target: 3, cash: 280_000, xp: 260 },
      { id: 'experienced-buy-4', title: 'Güçlü Stok', description: 'Bu hafta 4 araç satın al.', metric: 'buy', target: 4, cash: 350_000, xp: 330 },
      { id: 'experienced-buy-selective', title: 'Seçici Alıcı', description: 'Bu hafta 3 araç satın al.', metric: 'buy', target: 3, cash: 300_000, xp: 280 },
    ],
    [
      { id: 'experienced-sell-3', title: 'Aktif Satıcı', description: 'Bu hafta 3 araç sat.', metric: 'sell', target: 3, cash: 320_000, xp: 300 },
      { id: 'experienced-sell-4', title: 'Satış Zinciri', description: 'Bu hafta 4 araç sat.', metric: 'sell', target: 4, cash: 400_000, xp: 370 },
      { id: 'experienced-sell-speed', title: 'Yüksek Tempo', description: 'Bu hafta 4 araç sat.', metric: 'sell', target: 4, cash: 420_000, xp: 390 },
    ],
    [
      { id: 'experienced-trade-6', title: 'Piyasa Takibi', description: 'Bu hafta toplam 6 alım veya satış yap.', metric: 'trade', target: 6, cash: 340_000, xp: 360 },
      { id: 'experienced-trade-8', title: 'Pazar Ustası', description: 'Bu hafta toplam 8 alım veya satış yap.', metric: 'trade', target: 8, cash: 480_000, xp: 500 },
      { id: 'experienced-trade-7', title: 'Yoğun Hafta', description: 'Bu hafta toplam 7 alım veya satış yap.', metric: 'trade', target: 7, cash: 420_000, xp: 400 },
    ],
    [
      { id: 'experienced-volume-4500k', title: 'Güçlü Ciro', description: 'Bu hafta 4.500.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 4_500_000, cash: 410_000, xp: 400 },
      { id: 'experienced-volume-5m', title: 'Yoğun Trafik', description: 'Bu hafta 5.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 5_000_000, cash: 450_000, xp: 450 },
      { id: 'experienced-volume-6m', title: 'Pazar Ağırlığı', description: 'Bu hafta 6.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 6_000_000, cash: 520_000, xp: 510 },
    ],
  ],
  expert: [
    [
      { id: 'expert-buy-5', title: 'Stok Ustası', description: 'Bu hafta 5 araç satın al.', metric: 'buy', target: 5, cash: 500_000, xp: 480 },
      { id: 'expert-buy-6', title: 'Büyük Alıcı', description: 'Bu hafta 6 araç satın al.', metric: 'buy', target: 6, cash: 590_000, xp: 560 },
      { id: 'expert-buy-premium', title: 'Portföy Büyüt', description: 'Bu hafta 5 araç satın al.', metric: 'buy', target: 5, cash: 530_000, xp: 510 },
    ],
    [
      { id: 'expert-sell-6', title: 'Galeri Temposu', description: 'Bu hafta 6 araç sat.', metric: 'sell', target: 6, cash: 650_000, xp: 600 },
      { id: 'expert-sell-7', title: 'Satış Makinesi', description: 'Bu hafta 7 araç sat.', metric: 'sell', target: 7, cash: 750_000, xp: 690 },
      { id: 'expert-sell-8', title: 'Pazar Lideri', description: 'Bu hafta 8 araç sat.', metric: 'sell', target: 8, cash: 860_000, xp: 780 },
    ],
    [
      { id: 'expert-trade-10', title: 'Ticaret Serisi', description: 'Bu hafta toplam 10 alım veya satış yap.', metric: 'trade', target: 10, cash: 620_000, xp: 650 },
      { id: 'expert-trade-14', title: 'Piyasa Hakimi', description: 'Bu hafta toplam 14 alım veya satış yap.', metric: 'trade', target: 14, cash: 720_000, xp: 750 },
      { id: 'expert-trade-12', title: 'Kesintisiz Ticaret', description: 'Bu hafta toplam 12 alım veya satış yap.', metric: 'trade', target: 12, cash: 700_000, xp: 680 },
    ],
    [
      { id: 'expert-volume-8m', title: 'Büyük Ciro', description: 'Bu hafta 8.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 8_000_000, cash: 720_000, xp: 720 },
      { id: 'expert-volume-10m', title: 'Büyük Oyuncu', description: 'Bu hafta 10.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 10_000_000, cash: 850_000, xp: 850 },
      { id: 'expert-volume-12m', title: 'Piyasa Devi', description: 'Bu hafta 12.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 12_000_000, cash: 980_000, xp: 950 },
    ],
  ],
};

export function difficultyForPriorTrades(priorTradeCount: number) {
  return DIFFICULTY_THRESHOLDS.find((item) => priorTradeCount >= item.minTrades) ?? DIFFICULTY_THRESHOLDS[DIFFICULTY_THRESHOLDS.length - 1];
}

export function missionsForWeek(weekKey: number, difficulty: WeeklyMissionDifficulty): Mission[] {
  const normalizedWeek = Math.abs(Math.trunc(weekKey));
  const selected = MISSION_POOLS[difficulty].map((variants, slotIndex) => variants[(normalizedWeek + slotIndex * 2) % variants.length]);
  const cashBudget = WEEKLY_MISSION_CASH_BUDGET[difficulty];
  const xpBudget = WEEKLY_MISSION_XP_BUDGET[difficulty];
  const sourceCashTotal = selected.reduce((sum, mission) => sum + mission.cash, 0);
  const sourceXpTotal = selected.reduce((sum, mission) => sum + mission.xp, 0);
  let assignedCash = 0;
  let assignedXp = 0;
  return selected.map((mission, index) => {
    const cash = index === selected.length - 1
      ? cashBudget - assignedCash
      : Math.round((mission.cash / sourceCashTotal) * cashBudget / 1_000) * 1_000;
    const xp = index === selected.length - 1
      ? xpBudget - assignedXp
      : Math.round((mission.xp / sourceXpTotal) * xpBudget / 5) * 5;
    assignedCash += cash;
    assignedXp += xp;
    return { ...mission, cash, xp };
  });
}

export function isMissionActiveAt(mission: Pick<Mission, 'availableFrom' | 'expiresAt'>, now: number) {
  return (mission.availableFrom === undefined || now >= mission.availableFrom)
    && (mission.expiresAt === undefined || now < mission.expiresAt);
}

const SPECIAL_TARGETS: Record<WeeklyMissionDifficulty, Record<'trade' | 'buy' | 'sell', number>> = {
  starter: { trade: 3, buy: 2, sell: 2 },
  developing: { trade: 5, buy: 3, sell: 3 },
  experienced: { trade: 8, buy: 4, sell: 4 },
  expert: { trade: 12, buy: 6, sell: 6 },
};

// Her hafta kısa bir İstanbul hafta sonu penceresinde tamamlanan tek bir özel
// görev görünür. Tema alım, satış ve karışık işlem arasında haftalık döner;
// hedef oyuncunun sabit haftalık zorluk kademesiyle artar. Takvim herkes için
// aynı ve sunucu kontrollüdür.
export function specialMissionForWeek(
  weekKey: number,
  difficulty: WeeklyMissionDifficulty,
  weekStart = Math.trunc(weekKey) * 7 * 24 * 60 * 60 * 1000,
): Mission {
  const rotation = Math.abs(Math.trunc(weekKey)) % 3;
  const targets = SPECIAL_TARGETS[difficulty];
  const templates = [
    {
      title: 'Hafta Sonu Baskını',
      metric: 'limitedTrade' as const,
      target: targets.trade,
      availableFrom: weekStart + (4 * 24 + 15) * 60 * 60 * 1000,
      expiresAt: weekStart + (7 * 24 - 3) * 60 * 60 * 1000,
      description: `Cuma 18.00 ile pazar gece yarısı arasında ${targets.trade} farklı araçta alım veya satış yap.`,
    },
    {
      title: 'Cumartesi Avı',
      metric: 'limitedBuy' as const,
      target: targets.buy,
      availableFrom: weekStart + (4 * 24 + 21) * 60 * 60 * 1000,
      expiresAt: weekStart + (5 * 24 + 21) * 60 * 60 * 1000,
      description: `Yalnızca cumartesi günü ${targets.buy} farklı araç satın al.`,
    },
    {
      title: 'Pazar Kapanışı',
      metric: 'limitedSell' as const,
      target: targets.sell,
      availableFrom: weekStart + (5 * 24 + 21) * 60 * 60 * 1000,
      expiresAt: weekStart + (7 * 24 - 3) * 60 * 60 * 1000,
      description: `Yalnızca pazar günü ${targets.sell} farklı araç sat.`,
    },
  ];
  const template = templates[rotation];
  const window = weeklySpecialWindow(weekKey, weekStart);
  return {
    id: `special-weekend-${weekKey}-${difficulty}`,
    ...template,
    availableFrom: window.availableFrom,
    expiresAt: window.expiresAt,
    cash: { starter: 75_000, developing: 140_000, experienced: 225_000, expert: 350_000 }[difficulty],
    xp: { starter: 75, developing: 130, experienced: 210, expert: 320 }[difficulty],
    special: true,
    promotionHours: 3,
  };
}

// Oyuncunun bu haftaki ilerlemesini transaction ile aynı atomik işlemde tutulan
// sayaçtan okur. Eski kayıtlar cursor tabanlı backfill tamamlanana kadar ödül
// talebi güvenli biçimde bekletilir; böylece eksik ilerlemeyle yanlış karar verilmez.
async function weeklyProgress(ctx: Parameters<typeof currentPlayer>[0], player: Doc<'players'>, now = Date.now()) {
  const { weekKey, start } = calendarWeekWindow(now);
  const priorTradeReadLimit = 40;
  const [metrics, backfillCompleted, priorBuys, priorSells] = await Promise.all([
    ctx.db.query('weeklyPlayerMetrics').withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', weekKey).eq('playerId', player._id)).unique(),
    weeklyMetricsBackfillCompleted(ctx),
    ctx.db.query('transactions').withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', player._id).lt('completedAt', start)).take(priorTradeReadLimit),
    ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', player._id).lt('completedAt', start)).take(priorTradeReadLimit),
  ]);
  const priorTradeCount = Math.min(priorTradeReadLimit, priorBuys.length + priorSells.length);
  const difficulty = difficultyForPriorTrades(priorTradeCount);
  const progress: Record<MissionMetric, number> = {
    sell: metrics?.sellCount ?? 0,
    buy: metrics?.buyCount ?? 0,
    trade: metrics?.tradeCount ?? 0,
    volume: metrics?.volume ?? 0,
    limitedTrade: metrics?.limitedTradeCount ?? 0,
    limitedBuy: metrics?.limitedBuyCount ?? 0,
    limitedSell: metrics?.limitedSellCount ?? 0,
  };
  return { weekKey, start, progress, difficulty, ready: backfillCompleted };
}

export const status = query({
  args: { refreshKey: v.number() },
  returns: v.union(v.null(), v.object({
    weekKey: v.number(),
    difficultyTier: v.union(v.literal('starter'), v.literal('developing'), v.literal('experienced'), v.literal('expert')),
    difficultyLabel: v.string(),
    syncing: v.boolean(),
    missions: v.array(v.object({
      id: v.string(),
      title: v.string(),
      description: v.string(),
      target: v.number(),
      metric: v.union(v.literal('sell'), v.literal('buy'), v.literal('trade'), v.literal('volume'), v.literal('limitedTrade'), v.literal('limitedBuy'), v.literal('limitedSell')),
      cash: v.number(),
      xp: v.number(),
      special: v.boolean(),
      availableFrom: v.optional(v.number()),
      expiresAt: v.optional(v.number()),
      promotionHours: v.number(),
      progress: v.number(),
      rawProgress: v.number(),
      completed: v.boolean(),
      claimed: v.boolean(),
    })),
  })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    // refreshKey yalnızca istemcinin geri sayımı yenileyip sorguyu tekrar çalıştırması
    // içindir; görev haftası ve süre durumu her zaman sunucu saatinden hesaplanır.
    void args.refreshKey;
    const now = Date.now();
    const { weekKey, start, progress, difficulty, ready } = await weeklyProgress(ctx, player, now);
    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const claimed = new Set(claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : []);
    return {
      weekKey,
      difficultyTier: difficulty.tier,
      difficultyLabel: difficulty.label,
      syncing: !ready,
      missions: [
        ...missionsForWeek(weekKey, difficulty.tier),
        ...([specialMissionForWeek(weekKey, difficulty.tier, start)].filter(Boolean) as Mission[]),
      ].map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        target: m.target,
        metric: m.metric,
        cash: m.cash,
        xp: m.xp,
        special: Boolean(m.special),
        availableFrom: m.availableFrom,
        expiresAt: m.expiresAt,
        promotionHours: m.promotionHours ?? 0,
        progress: Math.min(progress[m.metric], m.target),
        rawProgress: progress[m.metric],
        completed: progress[m.metric] >= m.target && isMissionActiveAt(m, now),
        claimed: claimed.has(m.id),
      })),
    };
  },
});

export const claim = mutation({
  args: { missionId: v.string() },
  returns: v.object({ cash: v.number(), xp: v.number(), promotionHours: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'claimWeeklyMission', 20, 60_000);
    const now = Date.now();
    const { weekKey, start, progress, difficulty, ready } = await weeklyProgress(ctx, player, now);
    if (!ready) throw new Error('Haftalık görev ilerlemesi güvenli şekilde eşitleniyor. Birkaç dakika sonra tekrar deneyin.');
    // Görev bu haftanın setinden doğrulanır (hafta değişince eski görev id'leri geçersiz).
    const mission = [
      ...missionsForWeek(weekKey, difficulty.tier),
      ...([specialMissionForWeek(weekKey, difficulty.tier, start)].filter(Boolean) as Mission[]),
    ].find((m) => m.id === args.missionId);
    if (!mission) throw new Error('Görev bulunamadı.');
    if (mission.availableFrom !== undefined && now < mission.availableFrom) {
      throw new Error('Bu süreli görev henüz başlamadı.');
    }
    if (mission.expiresAt !== undefined && now >= mission.expiresAt) {
      throw new Error('Bu süreli görevin süresi doldu.');
    }
    if (progress[mission.metric] < mission.target) throw new Error('Bu görevi henüz tamamlamadın.');

    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const currentClaimed = claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : [];
    if (currentClaimed.includes(mission.id)) throw new Error('Bu görev ödülünü bu hafta zaten aldın.');

    const xpRes = await applyXpAndPatch(
      ctx,
      player,
      [{ reason: 'achievement', label: `Haftalık görev: ${mission.title}`, amount: mission.xp }],
      (xp) => ({ balance: player.balance + mission.cash + levelUpBonus(player.level, xp.level) }),
    );
    const bonus = levelUpBonus(player.level, xpRes.level);
    await recordWeeklyActivity(ctx, player, {
      missionCompletions: 1,
      xp: xpRes.xp - player.xp,
    }, now);
    await notifyLevelUp(ctx, player._id, xpRes.level, bonus);

    if (mission.promotionHours) {
      await ctx.db.insert('promotionEntitlements', {
        playerId: player._id,
        source: 'weekly_mission',
        durationHours: mission.promotionHours,
        status: 'available',
        createdAt: now,
        balanceCounted: true,
      });
      await adjustPromotionBalance(ctx, player._id, 1);
    }

    const nextClaimed = [...currentClaimed, mission.id];
    if (claimRow) await ctx.db.patch(claimRow._id, { weekKey, claimedIds: nextClaimed, updatedAt: now });
    else await ctx.db.insert('weeklyMissionClaims', { playerId: player._id, weekKey, claimedIds: nextClaimed, updatedAt: now });
    await recordBattlePassActivity(ctx, player._id, 'weekly_mission', `${weekKey}:${mission.id}`, BP_ACTIVITY_XP.weeklyMission, now);

    await insertNotification(ctx, {
      playerId: player._id,
      type: 'weekly_mission',
      title: `Görev tamamlandı: ${mission.title}`,
      message: `+${fmt(mission.cash)} ₺, +${mission.xp} XP${mission.promotionHours ? ` ve ${mission.promotionHours} saatlik öne çıkarma jetonu` : ''} kazandın.`,
      read: false,
      createdAt: now,
    });
    return { cash: mission.cash, xp: mission.xp, promotionHours: mission.promotionHours ?? 0 };
  },
});
