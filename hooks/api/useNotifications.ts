import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyNotifications() {
  return useQuery(api.notifications.mine) ?? [];
}

export function useMyNotificationsState() {
  const notifications = useQuery(api.notifications.mine);
  return { items: notifications ?? [], isLoading: notifications === undefined };
}

export function useUnreadNotificationCount() {
  const notifications = useQuery(api.notifications.mine);
  return notifications?.reduce(
    (count, notification) => count + (notification.read ? 0 : 1),
    0,
  ) ?? 0;
}

export function useNotificationMutations() {
  const markAllReadOnce = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const removeNotification = useMutation(api.notifications.remove);
  const removeAllOnce = useMutation(api.notifications.removeAll);
  // Sunucu tek çağrıda sınırlı sayıda bildirim işler; kalan varsa devam eder.
  const markAllRead = async () => {
    for (let pass = 0; pass < 10; pass += 1) {
      const result = await markAllReadOnce({});
      if (!result?.remaining) break;
    }
  };
  const removeAllNotifications = async () => {
    for (let pass = 0; pass < 10; pass += 1) {
      const result = await removeAllOnce({});
      if (!result?.remaining) break;
    }
  };
  return { markAllRead, markRead, removeNotification, removeAllNotifications };
}
