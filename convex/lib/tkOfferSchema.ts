import { v } from 'convex/values';

export const tkOfferVehicle = v.object({
  brand: v.string(), model: v.string(), trim: v.string(), year: v.number(), mileage: v.number(),
  category: v.string(),
  color: v.string(), colorName: v.string(), fuel: v.string(), transmission: v.string(),
  bodyType: v.string(), model3d: v.string(), photoStorageId: v.id('_storage'),
  motorPower: v.number(), engineVolume: v.number(), traction: v.string(), marketValue: v.number(),
  rarity: v.union(v.literal('rare'), v.literal('unique')), specialName: v.string(),
  condition: v.object({
    enginePercent: v.number(), transmissionPercent: v.number(), bodyPercent: v.number(),
    paintedParts: v.array(v.string()), replacedParts: v.array(v.string()), damageRecord: v.number(),
    airbagStatus: v.string(), mileageVerified: v.boolean(), overallPercent: v.number(),
  }),
});
