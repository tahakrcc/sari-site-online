import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';
import { internalMutation } from './functions';
import { carQuizDay } from '../shared/carQuiz';
import { dailyDuelSchedule, DAILY_DUEL_MIN_LEVEL } from '../shared/dailyDuels';
import { GARAGE_CONTEST_VOTE_MIN_LEVEL } from '../shared/economyConfig';
import { getContestWeek } from './lib/contest';
import { notify } from './lib/notify';
import { notificationAllowed } from '../shared/notificationPreferences';

const sweep = makeFunctionReference<'mutation', { cursor?: string; dayKey?: string }, null>('activityReminderNotifications:sendDue');
const HOUR_MS = 3_600_000;

// Once at 18:00 Istanbul time. Explicit opt-in only; no default marketing push.
// Each transaction handles one bounded page and schedules the next one itself.
export const sendDue = internalMutation({
  args: { cursor: v.optional(v.string()), dayKey: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const dayKey = carQuizDay(now).dayKey;
    if (args.dayKey && args.dayKey !== dayKey) return null;
    const localHour = new Date(now + 3 * HOUR_MS).getUTCHours();
    if (localHour < 10 || localHour >= 21) return null;
    const page = await ctx.db.query('players').paginate({ numItems: 20, cursor: args.cursor ?? null });
    const quizPack = await ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique();
    const duel = dailyDuelSchedule(now);
    const contest = getContestWeek(now);
    const openMatch = duel.phase === 'voting'
      ? await ctx.db.query('dailyDuelMatches').withIndex('by_day_status', q => q.eq('dayKey', duel.dayKey).eq('status', 'open')).first()
      : null;
    const contestEntry = await ctx.db.query('contestEntries').withIndex('by_week', q => q.eq('weekKey', contest.weekKey)).first();
    for (const player of page.page) {
      if (player.accountStatus === 'deletion_pending' || player.accountStatus === 'deleted'
        || player.banPermanent || (player.bannedUntil ?? 0) > now) continue;
      const prefs = await ctx.db.query('notificationPreferences').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
      const push = notificationAllowed(prefs?.values, 'activity_reminder', 'push');
      const inApp = notificationAllowed(prefs?.values, 'activity_reminder', 'inApp');
      if (!push && !inApp) continue;
      if (await ctx.db.query('activityReminderDeliveries').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).unique()) continue;
      const quizDay = quizPack ? await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).unique() : null;
      const activeQuiz = quizPack && quizDay
        ? await ctx.db.query('carQuizSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', player._id).eq('status', 'active')).unique()
        : null;
      const quizPending = !!quizPack && (!quizDay || quizDay.runsStarted < quizDay.unlockedRuns || !!activeQuiz && activeQuiz.expiresAt > now);
      const duelProgress = openMatch && player.level >= DAILY_DUEL_MIN_LEVEL
        ? await ctx.db.query('dailyDuelVoteProgress').withIndex('by_day_player', q => q.eq('dayKey', duel.dayKey).eq('playerId', player._id)).unique()
        : null;
      const duelPending = !!openMatch && player.level >= DAILY_DUEL_MIN_LEVEL && (duelProgress?.totalVoteCount ?? 0) === 0;
      const contestVote = contestEntry && player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL
        ? await ctx.db.query('contestVotes').withIndex('by_week_voter', q => q.eq('weekKey', contest.weekKey).eq('voterId', player._id)).unique()
        : null;
      const contestPending = !!contestEntry && player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL && !contestVote;
      const options = [
        quizPending && { activity: 'quiz' as const, title: 'Bugünün Araç Bil turu hazır', message: 'Araçları tanı, günlük turunu tamamla.', url: '/car-quiz' },
        duelPending && { activity: 'duel' as const, title: 'Günlük düelloda oy zamanı', message: 'Bugünün araç eşleşmelerine göz at.', url: '/daily-duel' },
        contestPending && { activity: 'contest' as const, title: 'Garaj oylaması devam ediyor', message: 'Bu haftanın garajlarına oy verebilirsin.', url: '/garage-contest' },
      ].filter((item): item is {activity:'quiz'|'duel'|'contest';title:string;message:string;url:string} => Boolean(item));
      if (!options.length) continue;
      // Rotate the first suggestion without random repetition across players/days.
      const selected = options[(Number(dayKey.slice(-2)) + player._id.charCodeAt(player._id.length - 1)) % options.length];
      await ctx.db.insert('activityReminderDeliveries', { playerId: player._id, dayKey, activity: selected.activity, createdAt: now });
      await notify(ctx, { playerId: player._id, type: 'activity_reminder', title: selected.title,
        message: selected.message, push, inApp, data: { url: selected.url }, now });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, sweep, { cursor: page.continueCursor, dayKey });
    return null;
  },
});
