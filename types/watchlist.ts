export type FavoriteListing = {
  id: string;
  listingId: string;
  vehicleId: string;
  playerId: string;
  title: string;
  priceAtSave: number;
  savedAt: string;
};

export type PriceAlert = {
  id: string;
  listingId: string;
  vehicleId: string;
  playerId: string;
  title: string;
  targetPrice: number;
  createdAt: string;
  active: boolean;
  triggeredAt?: string;
};

export type MarketNotification = {
  id: string;
  playerId: string;
  listingId: string;
  vehicleId: string;
  type: 'price_drop' | 'sold' | 'removed' | 'followed_listing';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
};
