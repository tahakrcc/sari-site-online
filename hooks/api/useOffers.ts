import { useEffect, useMemo } from 'react';
import { useQuery, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';
import { VehicleOffer } from '@/types/offer';

const toVehicleOffer = (offer: any): VehicleOffer => ({
  ...offer,
  id: String(offer.id ?? offer._id),
  listingId: offer.listingGameId,
  vehicleId: offer.vehicleGameId,
  createdAt: new Date(offer.createdAt).toISOString(),
  updatedAt: new Date(offer.updatedAt).toISOString(),
  expiresAt: offer.expiresAt ? new Date(offer.expiresAt).toISOString() : undefined,
  sellerAcceptedAt: offer.sellerAcceptedAt ? new Date(offer.sellerAcceptedAt).toISOString() : undefined,
  lastFundsReadyNotifiedAt: offer.lastFundsReadyNotifiedAt ? new Date(offer.lastFundsReadyNotifiedAt).toISOString() : undefined,
  events: offer.events.map((event: any) => ({
    ...event,
    createdAt: new Date(event.createdAt).toISOString(),
  })),
  otherAvatar: offer.otherAvatar,
  otherFrame: offer.otherFrame,
  otherBadge: offer.otherBadge,
});

export function useOffersForListing(listingId?: string): VehicleOffer[] {
  const offers = useQuery(api.offers.forListing, listingId ? { listingGameId: listingId } : 'skip');
  return (offers ?? []).map(toVehicleOffer);
}

export function useMyOffersState() {
  const buyer = usePaginatedQuery(api.offers.mineAsBuyerPaged, {}, { initialNumItems: 30 });
  const seller = usePaginatedQuery(api.offers.mineAsSellerPaged, {}, { initialNumItems: 30 });
  useEffect(() => {
    if (buyer.status === 'CanLoadMore' && buyer.results.length === 0) buyer.loadMore(30);
  }, [buyer.status, buyer.results.length, buyer.loadMore]);
  useEffect(() => {
    if (seller.status === 'CanLoadMore' && seller.results.length === 0) seller.loadMore(30);
  }, [seller.status, seller.results.length, seller.loadMore]);
  const items = useMemo(() => {
    const unique = new Map<string, VehicleOffer>();
    [...buyer.results, ...seller.results].map(toVehicleOffer).forEach((offer) => unique.set(offer.id, offer));
    return [...unique.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [buyer.results, seller.results]);
  return {
    items,
    isLoading: buyer.status === 'LoadingFirstPage' || seller.status === 'LoadingFirstPage',
    isLoadingMore: buyer.status === 'LoadingMore' || seller.status === 'LoadingMore',
    canLoadMore: buyer.status === 'CanLoadMore' || seller.status === 'CanLoadMore',
    loadMore: () => {
      if (buyer.status === 'CanLoadMore') buyer.loadMore(30);
      if (seller.status === 'CanLoadMore') seller.loadMore(30);
    },
  };
}

export function useOfferMutations() {
  // Hepsi sunucu gerektirir; offline'ken anında OfflineError → ekran mesaj gösterir.
  const submitOffer = useOnlineMutation(api.offers.submit);
  const respondToOffer = useOnlineMutation(api.offers.respond);
  const withdrawOffer = useOnlineMutation(api.offers.withdraw);
  const notifyFundsReady = useOnlineMutation(api.offers.notifyFundsReady);
  const completeAfterFunds = useOnlineMutation(api.offers.completeAfterFunds);

  return { submitOffer, respondToOffer, withdrawOffer, notifyFundsReady, completeAfterFunds };
}
