import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useAdPromotionStatus() {
  return useQuery(api.ads.status, {});
}

export function useAdPromotionMutations() {
  return {
    createRewardIntent: useMutation(api.ads.createRewardIntent),
    usePackageRight: useMutation(api.ads.usePackageRight),
  };
}
