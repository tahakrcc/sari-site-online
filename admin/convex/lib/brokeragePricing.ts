import { v } from 'convex/values';

export const brokeragePricingProfile = v.object({ version: v.literal('checked_margin_v1'), askPositionBps: v.number(), floorPositionBps: v.number() });
export const CHECKED_MARGIN_PROFILE = Object.freeze({ askingMinBps: 10000, askingMaxBps: 10600,
  floorMinBps: 7500, floorMaxBps: 8300, verifiedEvidencePoints: 25 });

// Admin-authored condition-adjusted reference remains the source of truth.
// This does not claim to infer vehicle value from an image or from seller claims.
export function candidatePricing(referenceValue: number, profile: { version: 'checked_margin_v1'; askPositionBps: number; floorPositionBps: number }) {
  if (!Number.isSafeInteger(referenceValue) || referenceValue < 1 || referenceValue > 100_000_000
    || profile.version !== 'checked_margin_v1'
    || [profile.askPositionBps, profile.floorPositionBps].some(n => !Number.isSafeInteger(n) || n < 0 || n > 10000)) throw new Error('BROKERAGE_INVALID_PRICING_PROFILE');
  const askingBps = CHECKED_MARGIN_PROFILE.askingMinBps + (CHECKED_MARGIN_PROFILE.askingMaxBps - CHECKED_MARGIN_PROFILE.askingMinBps) * profile.askPositionBps / 10000;
  const floorBps = CHECKED_MARGIN_PROFILE.floorMinBps + (CHECKED_MARGIN_PROFILE.floorMaxBps - CHECKED_MARGIN_PROFILE.floorMinBps) * profile.floorPositionBps / 10000;
  return { askingPrice: Math.max(1, Math.round(referenceValue * askingBps / 10000)), floorPrice: Math.max(1, Math.round(referenceValue * floorBps / 10000)) };
}
