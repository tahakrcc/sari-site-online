import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { calendarWeekWindow } from './lib/calendar';
import { applyXp } from './lib/xp';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

type MissionMetric = 'sell' | 'buy' | 'auctionWin' | 'volume';
type Mission = { id: string; title: string; description: string; metric: MissionMetric; target: number; cash: number; xp: number };

// Görev havuzu: her metrik için birkaç zorluk varyantı. Her hafta metrik başına
// bir varyant seçilir; seçim weekKey'e göre deterministiktir (o hafta tüm oyuncular
// aynı görevleri görür) ve hafta değiştikçe görevler otomatik döner/değişir.
const MISSION_POOL: Record<MissionMetric, Mission[]> = {
  sell: [
    { id: 'sell-2', title: 'Hızlı Satıcı', description: 'Bu hafta 2 araç sat.', metric: 'sell', target: 2, cash: 220_000, xp: 200 },
    { id: 'sell-3', title: 'Aktif Satıcı', description: 'Bu hafta 3 araç sat.', metric: 'sell', target: 3, cash: 320_000, xp: 300 },
    { id: 'sell-5', title: 'Galeri Temposu', description: 'Bu hafta 5 araç sat.', metric: 'sell', target: 5, cash: 550_000, xp: 500 },
  ],
  buy: [
    { id: 'buy-2', title: 'Fırsatçı', description: 'Bu hafta 2 araç satın al.', metric: 'buy', target: 2, cash: 180_000, xp: 160 },
    { id: 'buy-3', title: 'Koleksiyoncu', description: 'Bu hafta 3 araç satın al.', metric: 'buy', target: 3, cash: 280_000, xp: 260 },
    { id: 'buy-4', title: 'Stokçu', description: 'Bu hafta 4 araç satın al.', metric: 'buy', target: 4, cash: 400_000, xp: 380 },
  ],
  auctionWin: [
    { id: 'auction-1', title: 'İhale Avcısı', description: 'Bu hafta 1 açık artırma kazan.', metric: 'auctionWin', target: 1, cash: 220_000, xp: 260 },
    { id: 'auction-2', title: 'Mezat Ustası', description: 'Bu hafta 2 açık artırma kazan.', metric: 'auctionWin', target: 2, cash: 480_000, xp: 500 },
  ],
  volume: [
    { id: 'volume-3m', title: 'Piyasa Hareketi', description: 'Bu hafta 3.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 3_000_000, cash: 300_000, xp: 300 },
    { id: 'volume-5m', title: 'Yoğun Trafik', description: 'Bu hafta 5.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 5_000_000, cash: 450_000, xp: 450 },
    { id: 'volume-8m', title: 'Büyük Oyuncu', description: 'Bu hafta 8.000.000 ₺ işlem hacmine ulaş.', metric: 'volume', target: 8_000_000, cash: 700_000, xp: 700 },
  ],
};

const METRIC_ORDER: MissionMetric[] = ['sell', 'buy', 'auctionWin', 'volume'];

// Verilen hafta için görev setini deterministik seçer. Her metrikten bir varyant;
// weekKey ilerledikçe indeksler kayar, böylece görevler her hafta değişir.
export function missionsForWeek(weekKey: number): Mission[] {
  return METRIC_ORDER.map((metric, i) => {
    const variants = MISSION_POOL[metric];
    const idx = Math.abs(Math.trunc(weekKey) + i * 3) % variants.length;
    return variants[idx];
  });
}

// Oyuncunun bu haftaki ilerlemesini transaction'lardan hesaplar.
async function weeklyProgress(ctx: Parameters<typeof currentPlayer>[0], player: Doc<'players'>) {
  const { weekKey, start, end } = calendarWeekWindow(Date.now());
  const [asBuyer, asSeller] = await Promise.all([
    ctx.db.query('transactions').withIndex('by_buyer', (q) => q.eq('buyerId', player._id)).collect(),
    ctx.db.query('transactions').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect(),
  ]);
  const inWeek = (t: Doc<'transactions'>) => t.completedAt >= start && t.completedAt < end;
  const buys = asBuyer.filter(inWeek);
  const sells = asSeller.filter(inWeek);

  // Wash trading koruması: aynı araç bir hafta içinde kaç kez alınıp satılırsa
  // satılsın görev ilerlemesine bir kez sayılır. Böylece iki hesap arasında aracı
  // döndürerek görev/hacim şişirmek mümkün olmaz (piyasa komisyonu da maliyet ekler).
  const uniqueByVehicle = (items: Doc<'transactions'>[]) => {
    const seen = new Map<string, Doc<'transactions'>>();
    for (const item of items) if (!seen.has(item.vehicleGameId)) seen.set(item.vehicleGameId, item);
    return [...seen.values()];
  };
  const uniqueBuys = uniqueByVehicle(buys);
  const uniqueSells = uniqueByVehicle(sells);
  const auctionWins = uniqueBuys.filter((t) => t.source === 'auction').length;
  const volume = uniqueBuys.reduce((s, t) => s + t.price, 0) + uniqueSells.reduce((s, t) => s + t.price, 0);
  const progress: Record<MissionMetric, number> = {
    sell: uniqueSells.length,
    buy: uniqueBuys.length,
    auctionWin: auctionWins,
    volume,
  };
  return { weekKey, progress };
}

export const status = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const { weekKey, progress } = await weeklyProgress(ctx, player);
    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const claimed = new Set(claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : []);
    return {
      weekKey,
      missions: missionsForWeek(weekKey).map((m) => ({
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
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'claimWeeklyMission', 20, 60_000);
    const { weekKey, progress } = await weeklyProgress(ctx, player);
    // Görev bu haftanın setinden doğrulanır (hafta değişince eski görev id'leri geçersiz).
    const mission = missionsForWeek(weekKey).find((m) => m.id === args.missionId);
    if (!mission) throw new Error('Görev bulunamadı.');
    if (progress[mission.metric] < mission.target) throw new Error('Bu görevi henüz tamamlamadın.');

    const claimRow = await ctx.db.query('weeklyMissionClaims').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const currentClaimed = claimRow && claimRow.weekKey === weekKey ? claimRow.claimedIds : [];
    if (currentClaimed.includes(mission.id)) throw new Error('Bu görev ödülünü bu hafta zaten aldın.');

    const now = Date.now();
    const xpRes = applyXp(player, [{ reason: 'achievement', label: `Haftalık görev: ${mission.title}`, amount: mission.xp }]);
    const bonus = levelUpBonus(player.level, xpRes.level);
    await ctx.db.patch(player._id, { balance: player.balance + mission.cash + bonus, ...xpRes });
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
