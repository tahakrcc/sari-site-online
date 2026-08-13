import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { VehicleOffer } from '@/types/offer';

export function useOffersForListing(listingId?: string): VehicleOffer[] {
  const offers = useQuery(api.offers.forListing, listingId ? { listingGameId: listingId } : 'skip');
  return (offers ?? []) as unknown as VehicleOffer[];
}

export function useMyOffers(): VehicleOffer[] {
  const offers = useQuery(api.offers.mine);
  return (offers ?? []) as unknown as VehicleOffer[];
}

export function useOfferMutations() {
  const submitOffer = useMutation(api.offers.submit);
  const respondToOffer = useMutation(api.offers.respond);
  
  return { submitOffer, respondToOffer };
}
