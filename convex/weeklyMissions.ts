import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { calendarWeekWindow } from './lib/calendar';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { WEEKLY_MISSION_CASH_BUDGET } from '../shared/economyConfig';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

type MissionMetric = 'sell' | 'buy' | 'trade' | 'volume';
type Mission = { id: string; title: string; description: string; metric: MissionMetric; target: number; cash: number; xp: number };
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
  const budget = WEEKLY_MISSION_CASH_BUDGET[difficulty];
  const sourceTotal = selected.reduce((sum, mission) => sum + mission.cash, 0);
  let assigned = 0;
  return selected.map((mission, index) => {
    const cash = index === selected.length - 1
      ? budget - assigned
      : Math.round((mission.cash / sourceTotal) * budget / 1_000) * 1_000;
    assigned += cash;
    return { ...mission, cash };
  });
}

// Oyuncunun bu haftaki ilerlemesini transaction'lardan hesaplar.
async function weeklyProgress(ctx: Parameters<typeof currentPlayer>[0], player: Doc<'players'>, now = Date.now()) {
  const { weekKey, start, end } = calendarWeekWindow(now);
  const priorTradeReadLimit = 40;
  const [asBuyer, asSeller, priorBuys, priorSells] = await Promise.all([
    ctx.db.query('transactions').withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', player._id).gte('completedAt', start).lt('completedAt', end)).take(200),
    ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', player._id).gte('completedAt', start).lt('completedAt', end)).take(200),
    ctx.db.query('transactions').withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', player._id).lt('completedAt', start)).take(priorTradeReadLimit),
    ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', player._id).lt('completedAt', start)).take(priorTradeReadLimit),
  ]);

  // Wash trading koruması: aynı araç bir hafta içinde kaç kez alınıp satılırsa
  // satılsın görev ilerlemesine bir kez sayılır. Böylece iki hesap arasında aracı
  // döndürerek görev/hacim şişirmek mümkün olmaz (piyasa komisyonu da maliyet ekler).
  const uniqueByVehicle = (items: Doc<'transactions'>[]) => {
    const seen = new Map<string, Doc<'transactions'>>();
    for (const item of items) if (!seen.has(item.vehicleGameId)) seen.set(item.vehicleGameId, item);
    return [...seen.values()];
  };
  const uniqueBuys = uniqueByVehicle(asBuyer);
  const uniqueSells = uniqueByVehicle(asSeller);
  const volume = uniqueBuys.reduce((s, t) => s + t.price, 0) + uniqueSells.reduce((s, t) => s + t.price, 0);
  const progress: Record<MissionMetric, number> = {
    sell: uniqueSells.length,
    buy: uniqueBuys.length,
    trade: uniqueBuys.length + uniqueSells.length,
    volume,
  };
  const priorTradeCount = Math.min(priorTradeReadLimit, priorBuys.length + priorSells.length);
  const difficulty = difficultyForPriorTrades(priorTradeCount);
  return { weekKey, progress, difficulty };
}

export const status = query({
  args: { refreshKey: v.number() },
  returns: v.union(v.null(), v.object({
    weekKey: v.number(),
    difficultyTier: v.union(v.literal('starter'), v.literal('developing'), v.literal('experienced'), v.literal('expert')),
    difficultyLabel: v.string(),
    missions: v.array(v.object({
      id: v.string(),
      title: v.string(),
      description: v.string(),
      target: v.number(),
      metric: v.union(v.literal('sell'), v.literal('buy'), v.literal('trade'), v.literal('volume')),
      cash: v.number(),
      xp: v.number(),
      progress: v.number(),
      rawProgress: v.number(),
      completed: v.boolean(),
      claimed: v.boolean(),
    })),
  })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const { weekKey, progress, difficulty } = await weeklyProgress(ctx, player, args.refreshKey);
    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const claimed = new Set(claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : []);
    return {
      weekKey,
      difficultyTier: difficulty.tier,
      difficultyLabel: difficulty.label,
      missions: missionsForWeek(weekKey, difficulty.tier).map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        target: m.target,
        metric: m.metric,
        cash: m.cash,
        xp: m.xp,
        progress: Math.min(progress[m.metric], m.target),
        rawProgress: progress[m.metric],
        completed: progress[m.metric] >= m.target,
        claimed: claimed.has(m.id),
      })),
    };
  },
});

export const claim = mutation({
  args: { missionId: v.string() },
  returns: v.object({ cash: v.number(), xp: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'claimWeeklyMission', 20, 60_000);
    const { weekKey, progress, difficulty } = await weeklyProgress(ctx, player);
    // Görev bu haftanın setinden doğrulanır (hafta değişince eski görev id'leri geçersiz).
    const mission = missionsForWeek(weekKey, difficulty.tier).find((m) => m.id === args.missionId);
    if (!mission) throw new Error('Görev bulunamadı.');
    if (progress[mission.metric] < mission.target) throw new Error('Bu görevi henüz tamamlamadın.');

    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const currentClaimed = claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : [];
    if (currentClaimed.includes(mission.id)) throw new Error('Bu görev ödülünü bu hafta zaten aldın.');

    const now = Date.now();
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

    const nextClaimed = [...currentClaimed, mission.id];
    if (claimRow) await ctx.db.patch(claimRow._id, { weekKey, claimedIds: nextClaimed, updatedAt: now });
    else await ctx.db.insert('weeklyMissionClaims', { playerId: player._id, weekKey, claimedIds: nextClaimed, updatedAt: now });

    await ctx.db.insert('notifications', {
      playerId: player._id,
      type: 'weekly_mission',
      title: `Görev tamamlandı: ${mission.title}`,
      message: `+${fmt(mission.cash)} ₺ ve +${mission.xp} XP kazandın.`,
      read: false,
      createdAt: now,
    });
    return { cash: mission.cash, xp: mission.xp };
  },
});
