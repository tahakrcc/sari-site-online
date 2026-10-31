import { MutationCtx } from '../_generated/server';
import { Id } from '../_generated/dataModel';
import { xpRewards, levelUpBonus } from './leveling';
import { recordWeeklyActivity } from './weeklyLeaderboard';
import { applyXpAndPatch } from './playerXp';
import { insertNotification } from './commonCounters';
import { FIRST_TRADE_ACHIEVEMENT_XP } from '../../shared/progressionConfig';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

type PlayerStats = {
  purchaseCount: number;
  saleCount: number;
  successfulSaleCount: number;
  totalTradeVolume: number;
  totalProfit: number;
  reputationRating: number;
  reputationReviewCount: number;
  level: number;
  followerCount: number;
  hasGallery: boolean;
  showcaseCount: number;
};

// Sunucuda otomatik açılan başarımlar. Her biri açılınca XP + nakit ödül verir.
export const ACHIEVEMENTS: { id: string; title: string; description: string; reward: number; xp?: number; when: (p: PlayerStats) => boolean }[] = [
  { id: 'first-purchase', title: 'İlk Anahtar', description: 'İlk aracını satın aldın.', reward: 100_000, xp: FIRST_TRADE_ACHIEVEMENT_XP, when: (p) => p.purchaseCount >= 1 },
  { id: 'first-sale', title: 'İlk Satış', description: 'İlk aracını sattın.', reward: 150_000, xp: FIRST_TRADE_ACHIEVEMENT_XP, when: (p) => p.saleCount >= 1 },
  { id: 'ten-sales', title: 'Piyasa Isındı', description: '10 başarılı satış yaptın.', reward: 400_000, when: (p) => p.successfulSaleCount >= 10 },
  { id: 'trusted-seller', title: 'Güvenilir Satıcı', description: '4.5 üzeri itibar puanına ulaştın.', reward: 300_000, when: (p) => p.reputationReviewCount >= 1 && p.reputationRating >= 4.5 },
  { id: 'market-veteran', title: 'Pazar Ustası', description: '25 başarılı satışa ulaştın.', reward: 750_000, when: (p) => p.successfulSaleCount >= 25 },
  { id: 'high-roller', title: 'Büyük Oyuncu', description: '20 milyon ₺ işlem hacmine ulaştın.', reward: 1_000_000, when: (p) => p.totalTradeVolume >= 20_000_000 },
  { id: 'profit-master', title: 'Kâr Ustası', description: '5 milyon ₺ toplam kâra ulaştın.', reward: 1_000_000, when: (p) => p.totalProfit >= 5_000_000 },
  // Al-sat dışındaki ilerleme yolları da ödüllendirilir (galeri, seviye, itibar, vitrin).
  { id: 'gallery-founder', title: 'Galeri Sahibi', description: 'Kendi galerini kurdun.', reward: 250_000, when: (p) => p.hasGallery },
  { id: 'level-10', title: 'Galerici', description: 'Seviye 10’a ulaştın.', reward: 150_000, when: (p) => p.level >= 10 },
  { id: 'level-25', title: 'Uzman Tüccar', description: 'Seviye 25’e ulaştın.', reward: 300_000, when: (p) => p.level >= 25 },
  { id: 'level-50', title: 'Piyasa Ustası', description: 'Seviye 50’ye ulaştın.', reward: 750_000, when: (p) => p.level >= 50 },
  { id: 'level-100', title: 'Efsane Galerici', description: 'Seviye 100’e ulaştın.', reward: 0, xp: 0, when: (p) => p.level >= 100 },
  { id: 'well-known', title: 'Tanınan Satıcı', description: '10 takipçiye ulaştın.', reward: 200_000, when: (p) => p.followerCount >= 10 },
  { id: 'showroom-star', title: 'Vitrin Yıldızı', description: 'Vitrinini 3 araçla doldurdun.', reward: 150_000, when: (p) => p.showcaseCount >= 3 },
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
    level: player.level,
    followerCount: player.followerCount,
    hasGallery: Boolean(player.gallery),
    showcaseCount: player.showcaseVehicleIds.length,
  };
  const unlockedAt = new Date().toISOString().slice(0, 10);
  const unlocked = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.when(stats));
  if (!unlocked.length) return;

  const now = Date.now();
  const added = unlocked.map((a) => ({ id: a.id, title: a.title, description: a.description, unlockedAt }));
  const cash = unlocked.reduce((sum, a) => sum + a.reward, 0);
  const xpAwards = unlocked.map((a) => ({ reason: 'achievement', label: `Başarım: ${a.title}`, amount: a.xp ?? xpRewards.achievement }));
  const xpRes = await applyXpAndPatch(ctx, player, xpAwards, (xp) => ({
    achievements: [...player.achievements, ...added],
    balance: player.balance + cash + levelUpBonus(player.level, xp.level),
  }));
  const bonus = levelUpBonus(player.level, xpRes.level);
  await recordWeeklyActivity(ctx, player, { xp: xpRes.xp - player.xp }, now);

  for (const a of unlocked) {
    await insertNotification(ctx, {
      playerId,
      type: 'achievement',
      title: `Başarım açıldı: ${a.title}`,
      message: [a.description, a.reward > 0 ? `+${fmt(a.reward)} ₺` : '', (a.xp ?? xpRewards.achievement) > 0 ? `+${a.xp ?? xpRewards.achievement} XP kazandın.` : 'Özel rozetin açıldı.'].filter(Boolean).join(' '),
      read: false,
      createdAt: now,
    });
  }
  if (bonus > 0) {
    await insertNotification(ctx, {
      playerId,
      type: 'level_up',
      title: `Seviye atladın! Seviye ${xpRes.level}`,
      message: `Başarım XP'siyle seviye atladın. +${fmt(bonus)} ₺ seviye ödülü hesabına eklendi.`,
      read: false,
      createdAt: now,
    });
  }
}
