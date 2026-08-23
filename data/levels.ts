import { PlayerXpReason, ProfileFrame } from '@/types/player';

export const MAX_PLAYER_LEVEL = 100;

// Daha kolay ilerleme (sunucu leveling.ts ile birebir aynı olmalı).
const earlyLevelThresholds = [0, 80, 200, 360, 560, 800, 1_080, 1_400, 1_760, 2_200];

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
  let total = earlyLevelThresholds.at(-1) ?? 2_200;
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

export const profileFrameUnlocks: { frame: ProfileFrame; label: string; level: number }[] = [
  { frame: 'standard', label: 'Çerçevesiz', level: 1 },
  { frame: 'silver', label: 'Gümüş Çerçeve', level: 5 },
  { frame: 'gold', label: 'Altın Çerçeve', level: 15 },
  { frame: 'platinum', label: 'Platin Çerçeve', level: 25 },
  { frame: 'legend', label: 'Efsane Çerçeve', level: 50 },
  { frame: 'admin', label: 'Yönetici Çerçevesi', level: 999 },
];

export function unlockedFramesForLevel(level: number, role: 'player' | 'admin' = 'player') {
  const frames = profileFrameUnlocks.filter((item) => level >= item.level).map((item) => item.frame);
  if (role === 'admin' && !frames.includes('admin')) frames.push('admin');
  return frames;
}

export function nextLevelXpFor(level: number) {
  return xpRequiredForLevel(Math.min(MAX_PLAYER_LEVEL, level + 1));
}

export function levelProgressPercent(xp: number, level: number) {
  if (level >= MAX_PLAYER_LEVEL) return 100;
  const currentFloor = xpRequiredForLevel(level);
  const nextThreshold = xpRequiredForLevel(level + 1);
  return Math.min(100, Math.max(0, Math.round(((xp - currentFloor) / (nextThreshold - currentFloor)) * 100)));
}
