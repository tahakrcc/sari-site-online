import type { QueryCtx, MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { validatedCandidate, type BrokeragePreferences } from './brokerageSearch';

export const campaignOrder = (a: Doc<'brokerageCampaigns'>, b: Doc<'brokerageCampaigns'>) =>
  b.priority - a.priority || a.startsAt - b.startsAt || String(a._id).localeCompare(String(b._id), 'en');
export async function selectCampaign(ctx: QueryCtx | MutationCtx, playerId: Id<'players'>, now: number) {
  const control = await ctx.db.query('brokerageCampaignControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
  if (!control) return null;
  if (control.campaignIds.length > 40) throw new Error('BROKERAGE_CAMPAIGN_LIMIT');
  const rows = await Promise.all(control.campaignIds.map(id => ctx.db.get(id)));
  const active = rows.filter((row): row is Doc<'brokerageCampaigns'> => !!row && row.status === 'published' && row.startsAt <= now && now < row.endsAt).sort(campaignOrder);
  const row = active[0];
  if (!row) return null;
  const used = await ctx.db.query('brokerageCampaignClaims').withIndex('by_campaignId_and_playerId', q => q.eq('campaignId', row._id).eq('playerId', playerId)).unique();
  return used ? null : row;
}
export const matchesPreferences = (c: Doc<'brokerageCandidates'>, p: BrokeragePreferences) => c.claim.askingPrice >= p.budgetMin && c.claim.askingPrice <= p.budgetMax
  && (p.vehicleType === 'any' || c.vehicleType === p.vehicleType) && (p.condition === 'mixed' || c.condition === p.condition);

export async function campaignPool(ctx: QueryCtx | MutationCtx, campaign: Doc<'brokerageCampaigns'>, normal: Awaited<ReturnType<typeof validatedCandidate>>[], maxTurns: number) {
  // Empty campaign pool deliberately inherits the SAME normal risk distribution.
  if (!campaign.candidateIds.length) return normal;
  if (campaign.candidateIds.length > 40) throw new Error('BROKERAGE_CAMPAIGN_POOL_LIMIT');
  return Promise.all(campaign.candidateIds.map(async id => {
    const candidate = await ctx.db.get(id);
    if (!candidate) throw new Error('BROKERAGE_MISSING_CANDIDATE');
    return validatedCandidate(ctx, candidate, maxTurns);
  }));
}
