import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';

// İnternet bağlantısı kesildiğinde ekranın en üstünde kalıcı bir uyarı gösterir.
export function OfflineNotice() {
  const { isOffline } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const checkingRef = useRef(false);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  const retry = async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    setFailed(false);
    try {
      // Refresh also notifies the shared NetworkStatusProvider subscription.
      await NetInfo.refresh();
    } catch {
      setFailed(true);
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  };

  if (!isOffline) return null;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel="İnternet bağlantısını yeniden kontrol et"
      accessibilityState={{ disabled: checking, busy: checking }} disabled={checking}
      onPress={retry} style={[styles.banner, { paddingTop: insets.top + 6 }]}>
      {checking ? <ActivityIndicator size="small" color={colors.surface} /> : <AppIcon name="warning" size={15} color={colors.surface} />}
      <Text accessibilityLiveRegion="polite" style={styles.text}>{checking
        ? 'Bağlantı kontrol ediliyor…'
        : failed ? 'Kontrol edilemedi — tekrar denemek için dokun'
        : 'İnternet bağlantısı yok — tekrar denemek için dokun'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10000,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingBottom: 8,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.danger,
  },
  text: { color: colors.surface, fontSize: 11, fontWeight: '900', textAlign: 'center' },
});
