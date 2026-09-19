import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useSafeRouter } from '@/lib/navigation';

import { useRegisterPushTokenMutation } from '@/hooks/api';
import { logBackgroundError } from '@/lib/errors';
import { useSettings } from '@/store/settings';

// Bildirim geldiğinde uygulama ön plandayken de banner/ses göster.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Girişli oyuncunun cihazını Expo push için kaydeder. AuthGate içinde mount edilir.
// Not: Expo push token'ı bir EAS projectId gerektirir; depo bir EAS projesine
// bağlanana kadar token alımı hata verir ve sessizce yutulur (uygulama etkilenmez).
export function PushRegistrar() {
  const router = useSafeRouter();
  const register = useRegisterPushTokenMutation();
  const notificationsEnabled = useSettings((state) => state.notifications);

  useEffect(() => {
    if (Platform.OS === 'web' || !notificationsEnabled) return;
    // Expo Go push token'ı (uzak bildirim) desteklemez; token kaydını atla.
    if (Constants.executionEnvironment === 'storeClient') return;
    let cancelled = false;
    const timer = setTimeout(() => { void (async () => {
      try {
        const existing = await Notifications.getPermissionsAsync();
        if (existing.status !== 'granted') return;
        const projectId =
          (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
          (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
        const tokenResponse = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
        if (!cancelled && tokenResponse?.data) await register({ token: tokenResponse.data });
      } catch (error) {
        logBackgroundError('push-register', error);
      }
    })(); }, 1_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [notificationsEnabled, register]);

  useEffect(() => {
    const handledResponseIds = new Set<string>();
    const routeFromResponse = (response: Notifications.NotificationResponse) => {
      const responseId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponseIds.has(responseId)) return;
      handledResponseIds.add(responseId);
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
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
    return () => subscription.remove();
  }, [router]);

  return null;
}
