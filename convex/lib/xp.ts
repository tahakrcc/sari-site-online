import { effectiveFrameUnlocks, levelFromXp, levelTitleFor, xpRequiredForLevel } from './leveling';
import { mergeAvatarUnlocks, unlockedAvatarsForLevel } from '../../lib/avatarProgression';

// Kazanılan XP'yi uygulayıp seviye/başlık/çerçeve alanlarını yeniden hesaplar.
export function xpPatch(
  currentXp: number,
  currentFrame: string,
  awards: { amount: number }[],
  currentAvatarUnlocks: string[] = ['driver'],
  currentLevel = 1,
  role = 'player',
  currentFrameUnlocks: string[] = [],
  hasGallery = false,
) {
  const gained = awards.reduce((total, award) => total + (award.amount > 0 ? award.amount : 0), 0);
  // Denge güncellemesi eski eşikleri yükselttiğinde mevcut oyuncuyu seviye
  // düşürme. Bir sonraki XP işleminde yeni seviyesinin tabanına uyumla.
  const xp = Math.max(currentXp + gained, xpRequiredForLevel(currentLevel));
  const level = levelFromXp(xp);
  const frames = effectiveFrameUnlocks(level, role, currentFrameUnlocks, hasGallery);
  const profileFrame = frames.includes(currentFrame) ? currentFrame : frames[frames.length - 1] ?? 'standard';
  return { xp, level, levelTitle: levelTitleFor(level), unlockedProfileFrames: frames, profileFrame, unlockedAvatarStyles: mergeAvatarUnlocks(currentAvatarUnlocks, unlockedAvatarsForLevel(level)) };
}

type XpEvent = { id: string; reason: string; label: string; amount: number; createdAt: number };

// xpPatch + XP olay geçmişini kaydeder (en son 50 olay). Oyuncu patch nesnesi döner.
export function applyXp(
  player: { xp: number; level?: number; role?: string; profileFrame: string; unlockedProfileFrames?: string[]; unlockedAvatarStyles?: string[]; xpEvents?: XpEvent[]; gallery?: unknown },
  awards: { reason: string; label: string; amount: number }[],
) {
  const valid = awards.filter((a) => a.amount > 0);
  const patch = xpPatch(player.xp, player.profileFrame, valid, player.unlockedAvatarStyles, player.level ?? 1, player.role, player.unlockedProfileFrames, Boolean(player.gallery));
  const now = Date.now();
  const newEvents: XpEvent[] = valid.map((a, i) => ({
    id: `xp-${now.toString(36)}-${i}-${Math.random().toString(36).slice(2, 7)}`,
    reason: a.reason,
    label: a.label,
    amount: a.amount,
    createdAt: now,
  }));
  return { ...patch, xpEvents: [...newEvents, ...(player.xpEvents ?? [])].slice(0, 50) };
}
