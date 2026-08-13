import { levelFromXp, levelTitleFor, unlockedFramesForLevel } from './leveling';

// Kazanılan XP'yi uygulayıp seviye/başlık/çerçeve alanlarını yeniden hesaplar.
export function xpPatch(
  currentXp: number,
  currentFrame: string,
  awards: { amount: number }[],
) {
  const gained = awards.reduce((total, award) => total + (award.amount > 0 ? award.amount : 0), 0);
  const xp = currentXp + gained;
  const level = levelFromXp(xp);
  const frames = unlockedFramesForLevel(level);
  const profileFrame = frames.includes(currentFrame) ? currentFrame : frames[frames.length - 1] ?? 'standard';
  return { xp, level, levelTitle: levelTitleFor(level), unlockedProfileFrames: frames, profileFrame };
}

type XpEvent = { id: string; reason: string; label: string; amount: number; createdAt: number };

// xpPatch + XP olay geçmişini kaydeder (en son 50 olay). Oyuncu patch nesnesi döner.
export function applyXp(
  player: { xp: number; profileFrame: string; xpEvents?: XpEvent[] },
  awards: { reason: string; label: string; amount: number }[],
) {
  const valid = awards.filter((a) => a.amount > 0);
  const patch = xpPatch(player.xp, player.profileFrame, valid);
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
