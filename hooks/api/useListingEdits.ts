import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

export function useListingEditRequest(requestId?: string) {
  return useQuery(
    api.listingEdits.getRequest,
    requestId ? { requestId: requestId as Id<'listingEditRequests'> } : 'skip',
  );
}

export function useListingEditMutations() {
  return {
    submitListingEdit: useMutation(api.listingEdits.submit),
    respondToListingEdit: useMutation(api.listingEdits.respond),
  };
}

