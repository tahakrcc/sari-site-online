import type { VehiclePrivateCondition } from './vehicle';

export type InspectionReport = {
  id: string;
  listingId: string;
  vehicleId: string;
  requestedBy: string;
  fee: number;
  inspectedAt: string;
  condition: VehiclePrivateCondition;
};

export function calculateInspectionFee(listingPrice: number) {
  return Math.max(7_500, Math.round((listingPrice * 0.004) / 500) * 500);
}
