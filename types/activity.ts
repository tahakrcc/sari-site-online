export type MarketActivityItem = {
  id: string;
  type: 'sale' | 'listing';
  accent: string;
  text: string;
  price: number;
  occurredAt: string;
  vehicleId: string;
};
