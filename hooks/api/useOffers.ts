import { useEffect, useMemo } from 'react';
import { useQuery, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';
import { VehicleOffer } from '@/types/offer';
import { orderedOfferInbox } from '@/lib/offerInboxOrder';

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
  return useOffersForListingState(listingId).items;
}

export function useOffersForListingState(listingId?: string) {
  const offers = useQuery(api.offers.forListing, listingId ? { listingGameId: listingId } : 'skip');
  return { items: (offers ?? []).map(toVehicleOffer), isLoading: Boolean(listingId && offers === undefined) };
}

export function useOfferById(offerId?: string) {
  const result = useQuery(api.offers.byId, offerId ? { offerId: offerId as Id<'offers'> } : 'skip');
  return { offer: result ? toVehicleOffer(result) : result, isLoading: Boolean(offerId && result === undefined) };
}

export function useMyOffersState() {
  const activeBuyerPending = usePaginatedQuery(api.offers.mineByStatusPaged, { role: 'buyer', status: 'pending' }, { initialNumItems: 12 });
  const activeSellerPending = usePaginatedQuery(api.offers.mineByStatusPaged, { role: 'seller', status: 'pending' }, { initialNumItems: 12 });
  const activeBuyerCountered = usePaginatedQuery(api.offers.mineByStatusPaged, { role: 'buyer', status: 'countered' }, { initialNumItems: 12 });
  const activeSellerCountered = usePaginatedQuery(api.offers.mineByStatusPaged, { role: 'seller', status: 'countered' }, { initialNumItems: 12 });
  const active = [activeBuyerPending, activeSellerPending, activeBuyerCountered, activeSellerCountered];
  const activeDone = active.every((lane) => lane.status === 'Exhausted');

  const resolvedBuyerRejected = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'buyer', status: 'rejected' } : 'skip', { initialNumItems: 12 });
  const resolvedSellerRejected = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'seller', status: 'rejected' } : 'skip', { initialNumItems: 12 });
  const resolvedBuyerCancelled = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'buyer', status: 'cancelled' } : 'skip', { initialNumItems: 12 });
  const resolvedSellerCancelled = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'seller', status: 'cancelled' } : 'skip', { initialNumItems: 12 });
  const resolvedBuyerExpired = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'buyer', status: 'expired' } : 'skip', { initialNumItems: 12 });
  const resolvedSellerExpired = usePaginatedQuery(api.offers.mineByStatusPaged, activeDone ? { role: 'seller', status: 'expired' } : 'skip', { initialNumItems: 12 });
  const resolved = [resolvedBuyerRejected, resolvedSellerRejected, resolvedBuyerCancelled, resolvedSellerCancelled, resolvedBuyerExpired, resolvedSellerExpired];
  const resolvedDone = activeDone && resolved.every((lane) => lane.status === 'Exhausted');

  const acceptedBuyer = usePaginatedQuery(api.offers.mineByStatusPaged, resolvedDone ? { role: 'buyer', status: 'accepted' } : 'skip', { initialNumItems: 12 });
  const acceptedSeller = usePaginatedQuery(api.offers.mineByStatusPaged, resolvedDone ? { role: 'seller', status: 'accepted' } : 'skip', { initialNumItems: 12 });
  const accepted = [acceptedBuyer, acceptedSeller];
  const current = !activeDone ? active : !resolvedDone ? resolved : accepted;

  // Gizlenen veya engellenen teklifler bir sayfayı tamamen boşaltabilir.
  // Kullanıcıya boş ekran bırakmadan imleci ilerlet.
  useEffect(() => {
    for (const lane of current) {
      if (lane.status === 'CanLoadMore' && lane.results.length === 0) lane.loadMore(12);
    }
  }, [current.map((lane) => `${lane.status}:${lane.results.length}`).join(':')]);
  const items = useMemo(() => {
    const asOrderedLanes = (lanes: typeof active) => lanes.map((lane) => ({
      items: lane.results.map(toVehicleOffer),
      hasMore: lane.status !== 'Exhausted',
    }));
    return orderedOfferInbox(asOrderedLanes(active), asOrderedLanes(resolved), asOrderedLanes(accepted), activeDone, resolvedDone);
  }, [
    ...active.map((lane) => lane.results), ...active.map((lane) => lane.status),
    ...resolved.map((lane) => lane.results), ...resolved.map((lane) => lane.status),
    ...accepted.map((lane) => lane.results), ...accepted.map((lane) => lane.status),
  ]);
  return {
    items,
    isLoading: current.some((lane) => lane.status === 'LoadingFirstPage'),
    isLoadingMore: current.some((lane) => lane.status === 'LoadingMore' || (items.length > 0 && lane.status === 'LoadingFirstPage')),
    activeCanLoadMore: !activeDone,
    canLoadMore: !activeDone || !resolvedDone || accepted.some((lane) => lane.status !== 'Exhausted'),
    loadMore: () => {
      for (const lane of current) if (lane.status === 'CanLoadMore') lane.loadMore(12);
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
  const hideResolvedOffer = useOnlineMutation(api.offers.hideResolved);

  return { submitOffer, respondToOffer, withdrawOffer, notifyFundsReady, completeAfterFunds, hideResolvedOffer };
}
