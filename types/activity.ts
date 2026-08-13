export type MarketActivityItem = {
  id: string;
  type: 'sale' | 'listing' | 'auction';
  accent: string;
  text: string;
  price: number;
  occurredAt: string;
  vehicleId: string;
};
