import { MutationCtx } from '../_generated/server';
import { Doc } from '../_generated/dataModel';

export const BODY_PARTS = [
  'front_bumper', 'hood', 'roof', 'trunk', 'rear_bumper',
  'left_front_fender', 'right_front_fender', 'left_front_door', 'right_front_door',
  'left_rear_door', 'right_rear_door',
];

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
export function synthesizeCondition(vehicle: { gameId: string; rarity: string; mileage: number }) {
  let state = hashSeed(vehicle.gameId) || 1;
  const rng = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5; state >>>= 0;
    return state / 0xffffffff;
  };
  const rarityBonus = vehicle.rarity === 'unique' ? 14 : vehicle.rarity === 'rare' ? 9 : vehicle.rarity === 'special' ? 5 : 0;
  const mileagePenalty = Math.min(22, vehicle.mileage / 14000);
  const clamp = (n: number) => Math.max(45, Math.min(98, Math.round(n)));
  const overall = clamp(72 + rarityBonus - mileagePenalty + (rng() - 0.5) * 16);
  const enginePercent = clamp(overall + (rng() - 0.4) * 12);
  const transmissionPercent = clamp(overall + (rng() - 0.4) * 12);
  const bodyPercent = clamp(overall + (rng() - 0.5) * 14);
  const painted: string[] = [];
  const replaced: string[] = [];
  const flaws = overall < 70 ? 3 : overall < 82 ? 2 : overall < 92 ? 1 : 0;
  for (let i = 0; i < flaws; i += 1) {
    const part = BODY_PARTS[Math.floor(rng() * BODY_PARTS.length)];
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
    paintedParts: painted,
    replacedParts: replaced,
    damageRecord,
    airbagStatus: overall < 65 ? 'deployed' : overall < 75 && rng() < 0.4 ? 'repaired' : 'original',
    mileageVerified: rng() > 0.15,
    overallPercent: overall,
  };
}

// Aracın gizli durum kaydını döndürür; yoksa deterministik üretip kalıcı olarak saklar.
// Galeri bir aracı devraldığında "ekspertiz yapmış" sayılır (rapor iliştirilir).
export async function ensureVehicleCondition(ctx: MutationCtx, vehicle: Doc<'vehicles'>) {
  const existing = await ctx.db
    .query('vehicleConditions')
    .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
    .unique();
  if (existing) return existing;
  const synthesized = synthesizeCondition(vehicle);
  const id = await ctx.db.insert('vehicleConditions', { vehicleGameId: vehicle.gameId, ...synthesized });
  return (await ctx.db.get(id))!;
}
