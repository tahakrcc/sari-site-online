import { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ConvexReactClient } from 'convex/react';
import { ConvexAuthProvider } from '@convex-dev/auth/react';

import { colors, spacing } from '@/constants/theme';
import { createAppConvexLogger } from '@/lib/convexLogger';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { OperationalReporter } from '@/components/OperationalReporter';

// Web'de uygulama telefondan Mac'in LAN IP'siyle açıldığında (ör. http://192.168.x.x:8081),
// Convex URL'sindeki 127.0.0.1/localhost'u sayfanın host'una çevir; yoksa telefon kendine
// bağlanmaya çalışır. Mac'te (localhost) ve native'de URL olduğu gibi kalır.
function resolveConvexUrl(url?: string) {
  if (!url) return url;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return url.replace('127.0.0.1', host).replace('localhost', host);
    }
  }
  return url;
}

const convexUrl = resolveConvexUrl(process.env.EXPO_PUBLIC_CONVEX_URL);
const convexLogger = createAppConvexLogger(({ title, message }) => {
  // Yakalanan işlem hatası aynı anda ekrana özel başlıkla gösterilebilir.
  // Kısa gecikme, özel uyarının önce gelmesini ve merkezi tekrar önleyicinin
  // genel sunucu uyarısını ikinci kez göstermemesini sağlar.
  setTimeout(() => LocalizedAlert.alert(title, message), 120);
});

// URL yalnızca geçerliyse istemciyi oluştur. `.env.local` sonradan yazıldıysa ve
// Expo yeniden başlatılmadıysa değişken derlemeye gömülmez → boş URL ile çökmesin.
const convex = convexUrl
  ? new ConvexReactClient(convexUrl, { unsavedChangesWarning: false, logger: convexLogger })
  : null;

// expo-secure-store tabanlı token deposu (mobil). Web'de provider kendi
// localStorage'ını kullanır, bu yüzden storage prop'u yalnızca native'de verilir.
const secureStorage = {
  getItem: SecureStore.getItemAsync,
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: SecureStore.deleteItemAsync,
};

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>Sunucu bağlantısı yapılandırılmadı</Text>
        <Text style={styles.text}>
          EXPO_PUBLIC_CONVEX_URL bulunamadı. Ayrı bir terminalde `npx convex dev` çalışıyor olmalı,
          ardından Expo sunucusunu önbelleği temizleyerek yeniden başlat:
        </Text>
        <Text style={styles.code}>npx expo start -c</Text>
      </View>
    );
  }
  return (
    <ConvexAuthProvider client={convex} storage={Platform.OS === 'web' ? undefined : secureStorage}>
      <OperationalReporter />
      {children}
    </ConvexAuthProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background },
  title: { color: colors.ink, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  text: { color: colors.muted, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: spacing.md },
  code: { color: colors.brandBlue, fontSize: 13, fontWeight: '800', marginTop: spacing.md },
});
