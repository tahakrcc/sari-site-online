import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyNotifications() {
  return useQuery(api.notifications.mine) ?? [];
}

export function useNotificationMutations() {
  const markAllRead = useMutation(api.notifications.markAllRead);
  return { markAllRead };
}
