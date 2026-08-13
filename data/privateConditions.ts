import { VehiclePrivateCondition } from '@/types/vehicle';

// Demo verisidir. Canlı sürümde yalnızca güvenli sunucu tarafında tutulacak.
export const seedPrivateConditions: Record<string, VehiclePrivateCondition> = {
  'SSO-A82F-7821': {
    enginePercent: 86, transmissionPercent: 91, bodyPercent: 78,
    paintedParts: ['left_front_fender', 'left_front_door'], replacedParts: [],
    damageRecord: 42_500, airbagStatus: 'original', mileageVerified: true, overallPercent: 84,
  },
  'SSO-C19K-4410': {
    enginePercent: 71, transmissionPercent: 76, bodyPercent: 64,
    paintedParts: ['hood', 'right_rear_door'], replacedParts: ['right_front_fender'],
    damageRecord: 118_000, airbagStatus: 'repaired', mileageVerified: true, overallPercent: 69,
  },
  'SSO-R77D-1089': {
    enginePercent: 94, transmissionPercent: 96, bodyPercent: 91,
    paintedParts: ['rear_bumper'], replacedParts: [],
    damageRecord: 18_000, airbagStatus: 'original', mileageVerified: true, overallPercent: 93,
  },
  'SSO-P04V-9632': {
    enginePercent: 62, transmissionPercent: 68, bodyPercent: 55,
    paintedParts: ['hood', 'roof', 'left_rear_door'], replacedParts: ['right_front_door', 'trunk'],
    damageRecord: 176_500, airbagStatus: 'deployed', mileageVerified: false, overallPercent: 59,
  },
  'SSO-TK1A-0042': {
    enginePercent: 83, transmissionPercent: 88, bodyPercent: 80,
    paintedParts: ['left_front_fender'], replacedParts: [],
    damageRecord: 31_000, airbagStatus: 'original', mileageVerified: true, overallPercent: 84,
  },
  'SSO-TK2V-0188': {
    enginePercent: 91, transmissionPercent: 93, bodyPercent: 87,
    paintedParts: ['rear_bumper'], replacedParts: [],
    damageRecord: 12_500, airbagStatus: 'original', mileageVerified: true, overallPercent: 90,
  },
};

['SSO-EV66-2025', 'SSO-TCR3-0350', 'SSO-KLS8-1984', 'SSO-MT25-1108', 'SSO-DN41-2806', 'SSO-ATV7-0462', 'SSO-KRV6-2024', 'SSO-UTV9-0088'].forEach((vehicleId, index) => {
  seedPrivateConditions[vehicleId] = { enginePercent: 89 - index, transmissionPercent: 92 - index, bodyPercent: 90 - index, paintedParts: [], replacedParts: [], damageRecord: 0, airbagStatus: 'original', mileageVerified: true, overallPercent: 90 - index };
});
