import { MutationCtx, QueryCtx } from '../_generated/server';
import { Doc } from '../_generated/dataModel';
import { CAR_PART_IDS, vehiclePartIds } from '../../shared/vehicleParts';
import { INSPECTION_REPORT_VALIDITY_MS } from '../../shared/inspection';

// Only condition/repair state belongs here; a price quote is not vehicle damage.
export function conditionFingerprint(condition: Doc<'vehicleConditions'>) {
  const { _id, _creationTime, vehicleGameId, scrapOffer, ...state } = condition;
  return JSON.stringify(Object.entries(state).sort(([a], [b]) => a.localeCompare(b)));
}

export async function inspectionIsCurrent(ctx: QueryCtx | MutationCtx, report: Doc<'inspections'>) {
  const condition = await ctx.db.query('vehicleConditions')
    .withIndex('by_vehicle', q => q.eq('vehicleGameId', report.vehicleGameId)).unique();
  if (!condition || report.expired) return false;
  if (report.conditionFingerprint) {
    // Also accept fingerprints from the first rollout, which included scrapOffer.
    try {
      const entries = JSON.parse(report.conditionFingerprint) as [string, unknown][];
      return JSON.stringify(entries.filter(([key]) => key !== 'scrapOffer').sort(([a], [b]) => a.localeCompare(b)))
        === conditionFingerprint(condition);
    } catch {
      return false;
    }
  }
  // Legacy paid reports contain a snapshot but no fingerprint. Preserve their
  // original expiry only if that snapshot still matches and no later repair or
  // accident occurred (legacy snapshots omit hidden damage/repair fields).
  const { scrapNote, ...snapshot } = report.condition;
  for (const [key, value] of Object.entries(snapshot)) {
    const current = condition[key as keyof typeof condition];
    if (JSON.stringify(value) !== JSON.stringify(current ?? (Array.isArray(value) ? [] : current))) return false;
  }
  if (JSON.stringify(report.condition.localPaintedParts ?? []) !== JSON.stringify(condition.localPaintedParts ?? [])) return false;
  for (const type of ['accident', 'maintenance'] as const) {
    const latest = await ctx.db.query('vehicleEvents').withIndex('by_vehicle_type', q =>
      q.eq('vehicleGameId', report.vehicleGameId).eq('type', type)).order('desc').first();
    if (latest && latest.createdAt > report.inspectedAt) return false;
  }
  return true;
}

export async function shareableInspection(ctx: MutationCtx, listing: Doc<'listings'>) {
  const sellerId = ctx.db.normalizeId('players', listing.sellerId);
  if (!sellerId || listing.kind === 'emergency' || listing.category === 'scrap') return null;
  const report = await ctx.db.query('inspections').withIndex('by_listing_requester', q =>
    q.eq('listingGameId', listing.gameId).eq('requestedBy', sellerId)).order('desc').first();
  if (!report || report.fee <= 0 || report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS <= Date.now()
    || !(await inspectionIsCurrent(ctx, report))) {
    return null;
  }
  return report;
}

export async function requireShareableInspection(ctx: MutationCtx, listing: Doc<'listings'>) {
  const report = await shareableInspection(ctx, listing);
  if (!report) throw new Error('Paylaşmak için önce bu ilana ait güncel bir ekspertiz raporu satın alın.');
  return report;
}

export const BODY_PARTS: string[] = [...CAR_PART_IDS];

function hashSeed(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Durum kaydı olmayan araçlar için gameId'den deterministik gerçek durum üretir.
// Herkes için tutarlı (aynı gameId → aynı durum).
export function synthesizeCondition(vehicle: { gameId: string; rarity: string; mileage: number; category?: string },
  overallRange?: { min: number; max: number }) {
  let state = hashSeed(vehicle.gameId) || 1;
  const rng = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5; state >>>= 0;
    return state / 0xffffffff;
  };
  const rarityBonus = vehicle.rarity === 'unique' ? 14 : vehicle.rarity === 'rare' ? 9 : vehicle.rarity === 'special' ? 5 : 0;
  const mileagePenalty = Math.min(22, vehicle.mileage / 14000);
  const clamp = (n: number) => Math.max(45, Math.min(98, Math.round(n)));
  const naturalOverall = 72 + rarityBonus - mileagePenalty + (rng() - 0.5) * 16;
  const overall = overallRange
    ? clamp(overallRange.min + (clamp(naturalOverall) - 45) / 53 * (overallRange.max - overallRange.min))
    : clamp(naturalOverall);
  const enginePercent = clamp(overall + (rng() - 0.4) * 12);
  const transmissionPercent = clamp(overall + (rng() - 0.4) * 12);
  const bodyPercent = clamp(overall + (rng() - 0.5) * 14);
  const painted: string[] = [];
  const replaced: string[] = [];
  const partsForVehicle = vehiclePartIds(vehicle.category);
  const flaws = overall < 70 ? 3 : overall < 82 ? 2 : overall < 92 ? 1 : 0;
  for (let i = 0; i < flaws; i += 1) {
    const part = partsForVehicle[Math.floor(rng() * partsForVehicle.length)];
    if (rng() < 0.3 && overall < 72) {
      const paintedIndex = painted.indexOf(part);
      if (paintedIndex >= 0) painted.splice(paintedIndex, 1);
      if (!replaced.includes(part)) replaced.push(part);
    } else if (!painted.includes(part) && !replaced.includes(part)) {
      painted.push(part);
    }
  }
  const damageRecord = overall < 68 ? Math.round((rng() * 150000 + 40000) / 500) * 500 : overall < 80 ? Math.round((rng() * 40000) / 500) * 500 : 0;
  return {
    enginePercent,
    transmissionPercent,
    bodyPercent,
    localPaintedParts: [] as string[],
    paintedParts: painted,
    replacedParts: replaced,
    damagedParts: [] as string[],
    damageClass: 'none' as const,
    damageVersion: 0,
    repairAttemptVersion: undefined,
    repairAttemptOutcome: undefined,
    damageSeverityByPart: {} as Record<string, number>,
    damageRecord,
    repairCost: 0,
    airbagStatus: overall < 55 ? 'deployed' : overall < 66 && replaced.length > 0 ? 'repaired' : 'original',
    mileageVerified: rng() > (overall < 75 ? 0.35 : 0.05),
    overallPercent: overall,
  };
}

// Aracın gizli durum kaydını döndürür; yoksa deterministik üretip kalıcı olarak saklar.
// Bu kayıt oluşturulması ücretli ekspertiz raporu yerine geçmez.
export async function ensureVehicleCondition(ctx: MutationCtx, vehicle: Doc<'vehicles'>) {
  const existing = await ctx.db
    .query('vehicleConditions')
    .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
    // Mükerrer kayda toleranslı ol; ayrıca varsa mevcut satırı bulup yeni bir
    // kopya OLUŞTURMAYARAK mükerrer üretimini kökten engeller.
    .first();
  if (existing) return existing;
  const synthesized = synthesizeCondition(vehicle);
  const id = await ctx.db.insert('vehicleConditions', { vehicleGameId: vehicle.gameId, ...synthesized });
  return (await ctx.db.get(id))!;
}
