import { RecentAcknowledgements } from '@/lib/recentAcknowledgements';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useSafeRouter } from '@/lib/navigation';

import { useClearMyPushTokensMutation, useRegisterPushTokenMutation, useUnregisterPushTokenMutation } from '@/hooks/api';
import { logBackgroundError } from '@/lib/errors';
import { useSettings } from '@/store/settings';
import { usePlayerStore } from '@/store/player';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';
import { noteNotificationResponseChecked, noteNotificationTap } from '@/lib/notificationTap';
import {
  ensureDevicePushRegistration,
  invalidatePushRegistration,
  markPushRegistrationPending,
  pushAvailable,
  pushPermissionAllowed,
  unregisterDevicePushRegistration,
  usePushRegistrationState,
} from '@/lib/pushRegistrationDevice';

let reportedFirebaseConfigError = false;

// Ön planda oyun içi bant gösterilir; aynı bildirim için sistem bandı açılmaz.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// Girişli oyuncunun cihaz kaydını izin, ağ ve hesap değişimlerinde uzlaştırır.
export function PushRegistrar() {
  const router = useSafeRouter();
  const markRead = useMutation(api.notifications.markRead);
  const register = useRegisterPushTokenMutation();
  const unregister = useUnregisterPushTokenMutation();
  const clearMyPushTokens = useClearMyPushTokensMutation();
  const accountId = usePlayerStore((state) => state.player.id);
  const notificationsEnabled = useSettings((state) => state.notifications);
  const settingsReady = useSettings((state) => state.ready);
  const setNotifications = useSettings((state) => state.setNotifications);
  const { isOffline } = useNetworkStatus();

  useEffect(() => {
    if (!pushAvailable() || !settingsReady || !accountId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let rerun = false;
    let failures = 0;
    const schedule = (delay: number) => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void reconcile(); }, delay);
    };
    const reconcile = async () => {
      if (cancelled) return;
      if (running) { rerun = true; return; }
      running = true;
      try {
        const permitted = await pushPermissionAllowed();
        if (cancelled) return;
        if (!permitted && notificationsEnabled) {
          markPushRegistrationPending(accountId, true);
          setNotifications(false);
        }
        if (isOffline) {
          const current = usePushRegistrationState.getState();
          if (permitted && notificationsEnabled && (current.accountId !== accountId || current.phase !== 'registered')) {
            markPushRegistrationPending(accountId, false);
          }
          schedule(15_000);
          return;
        }
        if (permitted && notificationsEnabled) await ensureDevicePushRegistration(accountId, register, unregister);
        else await unregisterDevicePushRegistration(accountId, unregister, clearMyPushTokens);
        failures = 0;
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : String(error);
        const firebaseConfigError = message.includes('Default FirebaseApp is not initialized')
          || message.includes('Unable to get Firebase Messaging instance');
        if (!firebaseConfigError || !reportedFirebaseConfigError) {
          logBackgroundError('push-reconcile', error);
        }
        if (firebaseConfigError) {
          reportedFirebaseConfigError = true;
          markPushRegistrationPending(accountId, false);
          return;
        }
        failures += 1;
        schedule(Math.min(60_000, 5_000 * 2 ** Math.min(failures - 1, 4)));
      } finally {
        running = false;
        if (rerun && !cancelled) { rerun = false; schedule(0); }
      }
    };
    schedule(1_000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule(0);
    });
    const tokenSubscription = Notifications.addPushTokenListener(() => {
      invalidatePushRegistration();
      schedule(0);
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      appStateSubscription.remove();
      tokenSubscription.remove();
    };
  }, [accountId, clearMyPushTokens, isOffline, notificationsEnabled, register, settingsReady, setNotifications, unregister]);

  useEffect(() => {
    const handledResponseIds = new RecentAcknowledgements();
    const routeFromResponse = (response: Notifications.NotificationResponse) => {
      const responseId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponseIds.has(responseId)) return;
      handledResponseIds.add(responseId);
      noteNotificationTap();
      void Notifications.dismissAllNotificationsAsync().catch((error) => logBackgroundError('push-dismiss', error));
      const notificationId = response.notification.request.content.data?.notificationId;
      if (typeof notificationId === 'string') {
        void markRead({ notificationId: notificationId as never }).catch((error) => logBackgroundError('push-mark-read', error));
      }
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) router.push(url as never);
      else router.push('/notifications');
    };

    // Listener önce kurulur; ardından native tarafta soğuk başlangıç için
    // saklanan yanıt okunur. Böylece bu iki adım arasındaki yeni dokunuş da
    // kaçmaz ve kimlik kümesi aynı yanıtın iki kez yönlendirmesini önler.
    const subscription = Notifications.addNotificationResponseReceivedListener(routeFromResponse);
    const initialResponse = Notifications.getLastNotificationResponse();
    if (initialResponse) {
      routeFromResponse(initialResponse);
      Notifications.clearLastNotificationResponse();
    }
    noteNotificationResponseChecked();
    return () => subscription.remove();
  }, [markRead, router]);

  return null;
}
