import { useAction, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useAdminMfaStatus() {
  return useQuery(api.adminMfa.status, {});
}

export function useAdminMfaActions() {
  return {
    beginEnrollment: useAction(api.adminMfa.beginEnrollment),
    confirmEnrollment: useAction(api.adminMfa.confirmEnrollment),
    verifyChallenge: useAction(api.adminMfa.verifyChallenge),
  };
}
