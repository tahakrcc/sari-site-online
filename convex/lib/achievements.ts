import { MutationCtx } from '../_generated/server';
import { Id } from '../_generated/dataModel';

type PlayerStats = {
  purchaseCount: number;
  saleCount: number;
  successfulSaleCount: number;
  totalTradeVolume: number;
  totalProfit: number;
  reputationRating: number;
  reputationReviewCount: number;
};

// Sunucuda otomatik açılan başarımlar (koşullar oyuncu istatistiklerinden değerlendirilir).
const ACHIEVEMENTS: { id: string; title: string; description: string; when: (p: PlayerStats) => boolean }[] = [
  { id: 'first-purchase', title: 'İlk Anahtar', description: 'İlk aracını satın aldın.', when: (p) => p.purchaseCount >= 1 },
  { id: 'first-sale', title: 'İlk Satış', description: 'İlk aracını sattın.', when: (p) => p.saleCount >= 1 },
  { id: 'ten-sales', title: 'Piyasa Isındı', description: '10 başarılı satış yaptın.', when: (p) => p.successfulSaleCount >= 10 },
  { id: 'trusted-seller', title: 'Güvenilir Satıcı', description: '4.5 üzeri itibar puanına ulaştın.', when: (p) => p.reputationReviewCount >= 1 && p.reputationRating >= 4.5 },
  { id: 'market-veteran', title: 'Pazar Ustası', description: '25 başarılı satışa ulaştın.', when: (p) => p.successfulSaleCount >= 25 },
  { id: 'high-roller', title: 'Büyük Oyuncu', description: '20 milyon ₺ işlem hacmine ulaştın.', when: (p) => p.totalTradeVolume >= 20_000_000 },
  { id: 'profit-master', title: 'Kâr Ustası', description: '5 milyon ₺ toplam kâra ulaştın.', when: (p) => p.totalProfit >= 5_000_000 },
];

// Oyuncunun yeni açılan başarımlarını ekler (idempotent). Stat değişince çağrılır.
export async function checkAchievements(ctx: MutationCtx, playerId: Id<'players'>) {
  const player = await ctx.db.get(playerId);
  if (!player) return;
  const have = new Set(player.achievements.map((a) => a.id));
  const stats: PlayerStats = {
    purchaseCount: player.purchaseCount,
    saleCount: player.saleCount,
    successfulSaleCount: player.successfulSaleCount,
    totalTradeVolume: player.totalTradeVolume,
    totalProfit: player.totalProfit,
    reputationRating: player.reputationRating,
    reputationReviewCount: player.reputationReviewCount,
  };
  const unlockedAt = new Date().toISOString().slice(0, 10);
  const added = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.when(stats)).map((a) => ({
    id: a.id,
    title: a.title,
    description: a.description,
    unlockedAt,
  }));
  if (added.length) {
    await ctx.db.patch(playerId, { achievements: [...player.achievements, ...added] });
  }
}
