import type { MutationCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';

export async function consumeCampaignEncounter(ctx: MutationCtx, session: Doc<'brokerageSessions'>, now: number) {
  if (!session.campaignId) return;
  const previous = await ctx.db.query('brokerageCampaignClaims').withIndex('by_campaignId_and_playerId', q =>
    q.eq('campaignId', session.campaignId!).eq('playerId', session.playerId)).unique();
  if (previous) {
    if (previous.sessionId !== session._id) throw new Error('BROKERAGE_CAMPAIGN_EXHAUSTED');
    return;
  }
  const campaign = await ctx.db.get(session.campaignId);
  if (!campaign) throw new Error('BROKERAGE_MISSING_CAMPAIGN');
  // End/disable after search start never invalidates the immutable encounter.
  await ctx.db.insert('brokerageCampaignClaims', { campaignId: campaign._id, playerId: session.playerId, sessionId: session._id, consumedAt: now });
  await ctx.db.patch(campaign._id, { foundCount: campaign.foundCount + 1 });
}
