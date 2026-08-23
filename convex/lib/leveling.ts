// data/levels.ts'in sunucu tarafı portu (alias'sız, saf fonksiyonlar).
export type PlayerXpReason =
  | 'purchase' | 'sale' | 'first_sale' | 'inspection'
  | 'sales_milestone' | 'achievement';

export const MAX_PLAYER_LEVEL = 100;
// Daha kolay ilerleme: erken seviye eşikleri düşürüldü. Seviye 10 (galeri açılışı)
// birkaç al-sat turuyla ulaşılabilir bir kilometre taşıdır.
const earlyLevelThresholds = [0, 80, 200, 360, 560, 800, 1_080, 1_400, 1_760, 2_200];

// Kolay ama emek-odaklı XP: sıradan işlemler makul, ZOR kazanımlar (ilk satış,
  // satış kilometre taşı ve başarım) belirgin şekilde daha çok verir.
export const xpRewards: Record<PlayerXpReason, number> = {
  purchase: 120,
  sale: 250,
  first_sale: 500,
  inspection: 40,
  sales_milestone: 500,
  achievement: 200,
};

export function xpRequiredForLevel(level: number) {
  const safeLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.floor(level)));
  if (safeLevel <= earlyLevelThresholds.length) return earlyLevelThresholds[safeLevel - 1];
  let total = earlyLevelThresholds[earlyLevelThresholds.length - 1] ?? 2_200;
  for (let currentLevel = 11; currentLevel <= safeLevel; currentLevel += 1) {
    total += 650 + (currentLevel - 10) * 90;
  }
  return total;
}

export function levelFromXp(xp: number) {
  let level = 1;
  while (level < MAX_PLAYER_LEVEL && xp >= xpRequiredForLevel(level + 1)) level += 1;
  return level;
}

export function levelTitleFor(level: number) {
  if (level >= 100) return 'Efsane Galerici';
  if (level >= 50) return 'Piyasa Ustası';
  if (level >= 25) return 'Uzman Tüccar';
  if (level >= 10) return 'Galerici';
  if (level >= 5) return 'Usta Adayı';
  return 'Acemi Satıcı';
}

const profileFrameUnlocks: { frame: string; level: number }[] = [
  { frame: 'standard', level: 1 },
  { frame: 'silver', level: 5 },
  { frame: 'gold', level: 15 },
  { frame: 'platinum', level: 25 },
  { frame: 'legend', level: 50 },
  { frame: 'admin', level: 999 },
];

export function unlockedFramesForLevel(level: number, role: string = 'player') {
  const frames = profileFrameUnlocks.filter((item) => level >= item.level).map((item) => item.frame);
  if ((role === 'admin' || role === 'owner') && !frames.includes('admin')) frames.push('admin');
  return frames;
}

export function nextLevelXpFor(level: number) {
  return xpRequiredForLevel(Math.min(MAX_PLAYER_LEVEL, level + 1));
}

// Seviye atlama nakit ödülü: geçilen her seviye için artan ödül; her 10. seviyede
// kilometre taşı bonusu. oldLevel < newLevel değilse 0.
export function levelUpBonus(oldLevel: number, newLevel: number): number {
  if (newLevel <= oldLevel) return 0;
  let total = 0;
  for (let level = oldLevel + 1; level <= newLevel; level += 1) {
    total += 50_000 + level * 10_000;
    if (level % 10 === 0) total += 250_000;
  }
  return total;
}
