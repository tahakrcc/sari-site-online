import { Id } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';

const FOLLOWER_SCAN_LIMIT = 500;
const NOTIFICATION_LIMIT = 100;

export async function notifyGalleryFollowers(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
  payload: {
    title: string;
    message: string;
    listingGameId?: string;
    vehicleGameId?: string;
  },
) {
  const players = await ctx.db.query('players').take(FOLLOWER_SCAN_LIMIT);
  const followers = players
    .filter((player) => player.followingPlayerIds.includes(galleryOwnerId))
    .slice(0, NOTIFICATION_LIMIT);
  const now = Date.now();
  let notified = 0;
  for (const follower of followers) {
    const recent = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', follower._id))
      .order('desc')
      .take(20);
    if (recent.some((notification) => notification.type === 'gallery_update' && notification.createdAt > now - 60 * 60 * 1000)) continue;
    await ctx.db.insert('notifications', {
      playerId: follower._id,
      listingGameId: payload.listingGameId,
      vehicleGameId: payload.vehicleGameId,
      type: 'gallery_update',
      title: payload.title,
      message: payload.message,
      read: false,
      createdAt: now,
    });
    notified += 1;
  }
  return notified;
}
