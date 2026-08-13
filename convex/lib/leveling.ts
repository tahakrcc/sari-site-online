// data/levels.ts'in sunucu tarafı portu (alias'sız, saf fonksiyonlar).
export type PlayerXpReason =
  | 'purchase' | 'sale' | 'first_sale' | 'inspection'
  | 'auction_win' | 'sales_milestone' | 'achievement';

export const MAX_PLAYER_LEVEL = 100;
const earlyLevelThresholds = [0, 100, 250, 450, 700, 1_000, 1_350, 1_750, 2_500, 3_500];

export const xpRewards: Record<PlayerXpReason, number> = {
  purchase: 100,
  sale: 150,
  first_sale: 250,
  inspection: 25,
  auction_win: 300,
  sales_milestone: 200,
  achievement: 75,
};

export function xpRequiredForLevel(level: number) {
  const safeLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.floor(level)));
  if (safeLevel <= earlyLevelThresholds.length) return earlyLevelThresholds[safeLevel - 1];
  let total = earlyLevelThresholds[earlyLevelThresholds.length - 1] ?? 3_500;
  for (let currentLevel = 11; currentLevel <= safeLevel; currentLevel += 1) {
    total += 1_000 + (currentLevel - 10) * 150;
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
];

export function unlockedFramesForLevel(level: number) {
  return profileFrameUnlocks.filter((item) => level >= item.level).map((item) => item.frame);
}

export function nextLevelXpFor(level: number) {
  return xpRequiredForLevel(Math.min(MAX_PLAYER_LEVEL, level + 1));
}
