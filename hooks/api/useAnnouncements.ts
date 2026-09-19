import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useActiveAnnouncements(enabled = true) {
  return useQuery(api.announcements.active, enabled ? {} : 'skip') ?? [];
}

export function useAnnouncementMutations() {
  const voteAnnouncement = useMutation(api.announcements.vote);
  return { voteAnnouncement };
}
