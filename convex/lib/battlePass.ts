import type { MutationCtx } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import { BP_ACTIVITY_XP, BP_LEVELS, BP_XP_PER_LEVEL } from '../../shared/battlePass';

export function istanbulDayKey(now: number) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export async function recordBattlePassActivity(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  kind: 'daily_checkin' | 'quiz' | 'duel' | 'weekly_mission',
  sourceKey: string,
  amount: number,
  now = Date.now(),
) {
  const season = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).first();
  if (!season || season.status !== 'active' || now < season.startsAt || now >= season.endsAt) return false;
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > Math.max(...Object.values(BP_ACTIVITY_XP))) throw new Error('BP XP miktarı geçersiz.');
  const eventKey = `bp:${season._id}:${playerId}:${kind}:${sourceKey}`;
  if (await ctx.db.query('battlePassXpEvents').withIndex('by_eventKey', q => q.eq('eventKey', eventKey)).unique()) return false;
  const progress = await ctx.db.query('battlePassProgress')
    .withIndex('by_player_season', q => q.eq('playerId', playerId).eq('seasonId', season._id)).unique();
  const xp = Math.min(BP_LEVELS * BP_XP_PER_LEVEL, (progress?.xp ?? 0) + amount);
  await ctx.db.insert('battlePassXpEvents', { playerId, seasonId: season._id, eventKey, kind, amount, createdAt: now });
  if (progress) await ctx.db.patch(progress._id, { xp, updatedAt: now });
  else await ctx.db.insert('battlePassProgress', { playerId, seasonId: season._id, xp, updatedAt: now });
  return true;
}
