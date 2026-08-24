import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useActiveAnnouncements() {
  return useQuery(api.announcements.active) ?? [];
}

export function useAllAnnouncements() {
  return useQuery(api.announcements.listAll);
}

export function useAnnouncementMutations() {
  const createAnnouncement = useMutation(api.announcements.create);
  const setAnnouncementActive = useMutation(api.announcements.setActive);
  const voteAnnouncement = useMutation(api.announcements.vote);
  return { createAnnouncement, setAnnouncementActive, voteAnnouncement };
}
