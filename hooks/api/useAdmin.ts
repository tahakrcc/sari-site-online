import { useMutation } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useAdminMutations() {
  const createAuction = useMutation(api.auctions.createAuction);
  const generateRandomListings = useMutation(api.admin.generateRandom);
  const forceRemoveListing = useMutation(api.admin.forceRemoveListing);
  const createSystemVehicle = useMutation(api.admin.createSystemVehicle);
  const importMarket = useMutation(api.seed.importMarket);
  return { createAuction, generateRandomListings, forceRemoveListing, createSystemVehicle, importMarket };
}
