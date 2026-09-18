import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';

// İnternet bağlantısı kesildiğinde ekranın en üstünde kalıcı bir uyarı gösterir.
// pointerEvents=none → başlık/geri butonu dokunuşlarını asla engellemez.
export function OfflineNotice() {
  const { isOffline } = useNetworkStatus();
  const insets = useSafeAreaInsets();

  if (!isOffline) return null;

  return (
    <View pointerEvents="none" style={[styles.banner, { paddingTop: insets.top + 6 }]}>
      <AppIcon name="warning" size={15} color={colors.surface} />
      <Text style={styles.text}>İnternet bağlantısı yok — lütfen internete bağlan</Text>
    </View>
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
