import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

import { useSettings } from '@/store/settings';

// İnce dokunsal geri bildirim. Web'de, haptics desteklemeyen cihazlarda ve kullanıcı
// ayarlardan titreşimi kapattığında sessizce no-op olur; hata asıl akışı etkilemez.
const safe = (fn: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  if (!useSettings.getState().haptics) return;
  fn().catch(() => {});
};

export const haptics = {
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  tap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  impact: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
};
