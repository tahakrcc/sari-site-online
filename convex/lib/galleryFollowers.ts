import { Id } from '../_generated/dataModel';
import { internalMutation, MutationCtx } from '../_generated/server';
import { internal } from '../_generated/api';
import { v } from 'convex/values';

const FOLLOWER_PAGE_SIZE = 100;

const followerPayload = v.object({
  title: v.string(),
  message: v.string(),
  listingGameId: v.optional(v.string()),
  vehicleGameId: v.optional(v.string()),
});

async function notifyFollowerPage(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
  payload: {
    title: string;
    message: string;
    listingGameId?: string;
    vehicleGameId?: string;
  },
  cursor: string | null,
) {
  const page = await ctx.db.query('playerFollows')
    .withIndex('by_followed', (q) => q.eq('followedId', galleryOwnerId))
    .paginate({ cursor, numItems: FOLLOWER_PAGE_SIZE });
  const followers = (await Promise.all(page.page.map((follow) => ctx.db.get(follow.followerId))))
    .filter((player): player is NonNullable<typeof player> => player !== null);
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
  return { page, notified };
}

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
  const { page, notified } = await notifyFollowerPage(ctx, galleryOwnerId, payload, null);
  if (!page.isDone) {
    await ctx.scheduler.runAfter(0, internal.lib.galleryFollowers.notifyGalleryFollowersBatch, {
      galleryOwnerId,
      payload,
      cursor: page.continueCursor,
    });
  }
  return notified;
}

export const notifyGalleryFollowersBatch = internalMutation({
  args: {
    galleryOwnerId: v.id('players'),
    payload: followerPayload,
    cursor: v.string(),
  },
  returns: v.object({ processed: v.number(), notified: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const { page, notified } = await notifyFollowerPage(
      ctx,
      args.galleryOwnerId,
      args.payload,
      args.cursor,
    );
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.lib.galleryFollowers.notifyGalleryFollowersBatch, {
        ...args,
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, notified, isDone: page.isDone };
  },
});
