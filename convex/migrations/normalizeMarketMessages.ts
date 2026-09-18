import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalMutation } from '../_generated/server';

const BATCH = 10;
const continueMigration = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { threads: number; messages: number; isDone: boolean }
>('migrations/normalizeMarketMessages:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ threads: v.number(), messages: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('messageThreads').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let messages = 0;
    for (const thread of page.page) {
      if (thread.messagesNormalizedAt) continue;
      for (const message of thread.messages) {
        const existing = await ctx.db.query('marketMessages')
          .withIndex('by_thread_messageId', (q) => q.eq('threadId', thread._id).eq('messageId', message.id))
          .unique();
        if (existing) continue;
        await ctx.db.insert('marketMessages', {
          threadId: thread._id,
          messageId: message.id,
          presetId: message.presetId,
          text: message.text,
          senderId: message.senderId,
          senderName: message.senderName,
          sentAt: message.sentAt,
          readByIds: message.readByIds,
          listingGameId: message.listingGameId,
          listingTitle: message.listingTitle,
        });
        messages += 1;
      }
      const participant1UnreadCount = thread.messages.filter((message) => message.senderId !== thread.participant1Id && !message.readByIds.includes(thread.participant1Id)).length;
      const participant2UnreadCount = thread.messages.filter((message) => message.senderId !== thread.participant2Id && !message.readByIds.includes(thread.participant2Id)).length;
      await ctx.db.patch(thread._id, {
        messagesNormalizedAt: Date.now(),
        participant1UnreadCount,
        participant2UnreadCount,
        messages: thread.messages.slice(-3),
      });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, continueMigration, { cursor: page.continueCursor });
    return { threads: page.page.length, messages, isDone: page.isDone };
  },
});
