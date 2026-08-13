import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useMyRentals() {
  return useQuery(api.rentals.mine) ?? { asRenter: [], asOwner: [] };
}

export function useActiveRentals() {
  return useQuery(api.rentals.activeRentals) ?? { asRenter: [], asOwner: [] };
}

export function useRentalRequestsForListing(listingGameId?: string) {
  return useQuery(api.rentals.forListing, listingGameId ? { listingGameId } : 'skip') ?? [];
}

export function useIncomingRentalCount() {
  return useQuery(api.rentals.incomingPendingCount) ?? 0;
}

export function useRentalMutations() {
  const requestRental = useMutation(api.rentals.request);
  const respondToRental = useMutation(api.rentals.respond);
  const cleanRental = useMutation(api.rentals.cleanRental);
  const repairRental = useMutation(api.rentals.repairRental);
  return { requestRental, respondToRental, cleanRental, repairRental };
}
