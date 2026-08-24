import { useMutation } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useAdminMutations() {
  const generateRandomListings = useMutation(api.admin.generateRandom);
  const generateBulkListings = useMutation(api.admin.generateBulkAction);
  const resumeBulkGeneration = useMutation(api.admin.resumeBulkGeneration);
  const forceRemoveListing = useMutation(api.admin.forceRemoveListing);
  const createSystemVehicle = useMutation(api.admin.createSystemVehicle);
  const generateSystemPhotoUploadUrl = useMutation(api.admin.generateSystemPhotoUploadUrl);
  const setSystemListingPhotos = useMutation(api.admin.setSystemListingPhotos);
  const triggerReplenishment = useMutation(api.systemReplenishment.triggerNow);
  return { generateRandomListings, generateBulkListings, resumeBulkGeneration, forceRemoveListing, createSystemVehicle, generateSystemPhotoUploadUrl, setSystemListingPhotos, triggerReplenishment };
}
