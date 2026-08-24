import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';

// @react-native-community/netinfo özel bir native modüldür ve Expo Go'da bulunmaz.
// Expo Go'da (storeClient) bu modüle hiç dokunmayız; uygulama çökmesin diye tembel
// require + try/catch ile korunur. Development build'de normal çalışır.
const isExpoGo = Constants.executionEnvironment === 'storeClient';

type NetInfoModule = {
  addEventListener: (cb: (state: { isConnected: boolean | null }) => void) => () => void;
};

function loadNetInfo(): NetInfoModule | null {
  if (isExpoGo) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('@react-native-community/netinfo').default as NetInfoModule;
  } catch {
    return null;
  }
}

// İnternet bağlantısı kesildiğinde ekranın en üstünde kalıcı bir uyarı gösterir.
// pointerEvents=none → başlık/geri butonu dokunuşlarını asla engellemez.
export function OfflineNotice() {
  const [offline, setOffline] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const NetInfo = loadNetInfo();
    if (!NetInfo) return; // Expo Go veya modül yok → sessizce devre dışı
    try {
      const unsubscribe = NetInfo.addEventListener((state) => {
        setOffline(state.isConnected === false);
      });
      return unsubscribe;
    } catch {
      return;
    }
  }, []);

  if (!offline) return null;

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
