import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyNotificationsState() {
  const result = usePaginatedQuery(api.notifications.minePaged, {}, { initialNumItems: 30 });
  return {
    items: result.results,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useUnreadNotificationCount(enabled = true) {
  return useQuery(api.notifications.unreadSummary, enabled ? {} : 'skip')?.unreadCount ?? 0;
}

export function useNotificationMutations() {
  const markAllReadMutation = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const removeNotification = useMutation(api.notifications.remove);
  const removeAllMutation = useMutation(api.notifications.removeAll);
  // Sunucu kalan partileri kendi kuyruğunda sonuna kadar sürdürür.
  const markAllRead = async () => { await markAllReadMutation({}); };
  const removeAllNotifications = async () => { await removeAllMutation({}); };
  return { markAllRead, markRead, removeNotification, removeAllNotifications };
}
