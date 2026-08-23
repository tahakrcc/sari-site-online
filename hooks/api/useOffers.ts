import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { VehicleOffer } from '@/types/offer';

const toVehicleOffer = (offer: any): VehicleOffer => ({
  ...offer,
  id: String(offer.id ?? offer._id),
  listingId: offer.listingGameId,
  vehicleId: offer.vehicleGameId,
  createdAt: new Date(offer.createdAt).toISOString(),
  updatedAt: new Date(offer.updatedAt).toISOString(),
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

export function useMyOffers(): VehicleOffer[] {
  const offers = useQuery(api.offers.mine);
  return (offers ?? []).map(toVehicleOffer);
}

export function useMyOffersState() {
  const offers = useQuery(api.offers.mine);
  return { items: (offers ?? []).map(toVehicleOffer), isLoading: offers === undefined };
}

export function useOfferMutations() {
  const submitOffer = useMutation(api.offers.submit);
  const respondToOffer = useMutation(api.offers.respond);
  
  return { submitOffer, respondToOffer };
}
