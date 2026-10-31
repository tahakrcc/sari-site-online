import { PlayerXpReason, ProfileFrame } from '@/types/player';
import { EARLY_LEVEL_THRESHOLDS, LATE_LEVEL_BASE_XP, LATE_LEVEL_XP_SLOPE, marketValueXpBonus, XP_REWARDS } from '@/shared/progressionConfig';

export const MAX_PLAYER_LEVEL = 100;

// Daha kolay ilerleme (sunucu leveling.ts ile birebir aynı olmalı).
const earlyLevelThresholds = EARLY_LEVEL_THRESHOLDS;

export const xpRewards: Record<PlayerXpReason, number> = { ...XP_REWARDS };
export { marketValueXpBonus };

export function xpRequiredForLevel(level: number) {
  const safeLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.floor(level)));
  if (safeLevel <= earlyLevelThresholds.length) return earlyLevelThresholds[safeLevel - 1];
  let total = earlyLevelThresholds.at(-1) ?? 2_200;
  for (let currentLevel = 11; currentLevel <= safeLevel; currentLevel += 1) {
    total += LATE_LEVEL_BASE_XP + (currentLevel - 10) * LATE_LEVEL_XP_SLOPE;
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
  if (level >= 90) return 'Piyasa İmparatoru';
  if (level >= 80) return 'Otomotiv Baronu';
  if (level >= 70) return 'Usta Galerici';
  if (level >= 60) return 'Kıdemli Tüccar';
  if (level >= 50) return 'Piyasa Ustası';
  if (level >= 25) return 'Uzman Tüccar';
  if (level >= 10) return 'Galerici';
  if (level >= 5) return 'Usta Adayı';
  return 'Acemi Satıcı';
}

export const profileFrameUnlocks: { frame: ProfileFrame; label: string; level: number; requiresGallery?: boolean }[] = [
  { frame: 'standard', label: 'Çerçevesiz', level: 1 },
  { frame: 'silver', label: 'Gümüş Çerçeve', level: 5 },
  { frame: 'gold', label: 'Altın Çerçeve', level: 15 },
  { frame: 'platinum', label: 'Platin Çerçeve', level: 25 },
  { frame: 'gallery-signature', label: 'Galeri İmzası', level: 35, requiresGallery: true },
  { frame: 'legend', label: 'Efsane Çerçeve', level: 50 },
  { frame: 'master', label: 'Usta Çerçevesi', level: 70 },
  { frame: 'elite', label: 'Elit Çerçeve', level: 90 },
  { frame: 'album-collector', label: 'Cilt 1 Koleksiyoncusu Çerçevesi', level: 999 },
  { frame: 'album-collector-v2', label: 'Cilt 2 Koleksiyoncusu Çerçevesi', level: 999 },
  { frame: 'album-collector-v3', label: 'Cilt 3 Koleksiyoncusu Çerçevesi', level: 999 },
  { frame: 'bp-season-one', label: 'BP Sezon Çerçevesi', level: 999 },
  { frame: 'admin', label: 'Yönetici Çerçevesi', level: 999 },
];

export const advancedLevelMilestones = [
  { level: 60, label: 'Kıdemli Tüccar unvanı' },
  { level: 70, label: 'Usta Galerici unvanı ve Usta Çerçevesi' },
  { level: 75, label: 'Galeri envanterine 5 ek araç kapasitesi' },
  { level: 80, label: 'Otomotiv Baronu unvanı' },
  { level: 90, label: 'Piyasa İmparatoru unvanı ve Elit Çerçeve' },
  { level: 100, label: 'Efsane Galerici unvanı ve özel rozet' },
] as const;

export function unlockedFramesForLevel(level: number, role: 'player' | 'admin' | 'owner' = 'player', hasGallery = false) {
  const frames = profileFrameUnlocks
    .filter((item) => level >= item.level && (!item.requiresGallery || hasGallery))
    .map((item) => item.frame);
  if ((role === 'admin' || role === 'owner') && !frames.includes('admin')) frames.push('admin');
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
