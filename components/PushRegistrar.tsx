import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

import { useRegisterPushTokenMutation } from '@/hooks/api';
import { logBackgroundError } from '@/lib/errors';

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
  const register = useRegisterPushTokenMutation();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    // Expo Go push token'ı (uzak bildirim) desteklemez; token kaydını atla.
    if (Constants.executionEnvironment === 'storeClient') return;
    let cancelled = false;
    (async () => {
      try {
        const existing = await Notifications.getPermissionsAsync();
        let status = existing.status;
        if (status !== 'granted') {
          const requested = await Notifications.requestPermissionsAsync();
          status = requested.status;
        }
        if (status !== 'granted') return;
        const projectId =
          (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
          (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
        const tokenResponse = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
        if (!cancelled && tokenResponse?.data) await register({ token: tokenResponse.data });
      } catch (error) {
        logBackgroundError('push-register', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [register]);

  return null;
}
