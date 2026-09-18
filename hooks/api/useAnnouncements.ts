import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useActiveAnnouncements() {
  return useQuery(api.announcements.active) ?? [];
}

export function useAnnouncementMutations() {
  const voteAnnouncement = useMutation(api.announcements.vote);
  return { voteAnnouncement };
}
