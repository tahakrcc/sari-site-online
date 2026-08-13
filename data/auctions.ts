import { VehicleAuction } from '@/types/auction';

export function auctionDisplayStatus(auction: VehicleAuction, now: number) {
  if (auction.status === 'ended' || now >= Date.parse(auction.endsAt)) return 'ended' as const;
  if (now < Date.parse(auction.startsAt)) return 'scheduled' as const;
  return 'active' as const;
}

export function highestAuctionBid(auction: VehicleAuction) {
  return [...auction.bids].sort((a, b) => b.amount - a.amount || Date.parse(a.placedAt) - Date.parse(b.placedAt))[0];
}

export function minimumNextBid(auction: VehicleAuction) {
  const highest = highestAuctionBid(auction);
  return highest ? highest.amount + auction.minimumIncrement : auction.startingPrice;
}

export function reservedAuctionBalance(auctions: VehicleAuction[], playerId: string, excludedAuctionId?: string, now = Date.now()) {
  return auctions
    .filter((auction) => auction.id !== excludedAuctionId && auction.status !== 'ended' && now < Date.parse(auction.endsAt))
    .reduce((total, auction) => {
      const highest = highestAuctionBid(auction);
      return highest?.bidder.id === playerId ? total + highest.amount : total;
    }, 0);
}

export function formatAuctionCountdown(targetAt: string, now: number) {
  const seconds = Math.max(0, Math.floor((Date.parse(targetAt) - now) / 1000));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainingSeconds = seconds % 60;
  if (days > 0) return `${days} gün ${hours} sa`;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}
