import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useSafeRouter } from '@/lib/navigation';
import { BRAND_MARKET_MIN_LEVEL } from '@/shared/featureUnlocks';
import { usePlayerStore } from '@/store/player';

export function BrandMarketGate({ children }: { children: ReactNode }) {
  const router = useSafeRouter();
  const level = usePlayerStore((state) => state.player.level);
  if (level >= BRAND_MARKET_MIN_LEVEL) return <>{children}</>;

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Marka Piyasası" compact onBack={() => router.back()} />
      <View style={styles.locked}>
        <View style={styles.icon}><AppIcon name="lock" size={31} color={colors.ink} /></View>
        <Text style={styles.title}>Borsa Seviye {BRAND_MARKET_MIN_LEVEL}’te açılır</Text>
        <Text style={styles.description}>Seviye atladığında marka endekslerini takip edip oyun parasıyla pay alıp satabilirsin.</Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/(tabs)' as never)} style={styles.button}>
          <Text style={styles.buttonText}>Ana sayfaya dön</Text>
        </Pressable>
      </View>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  locked: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  icon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.primary },
  title: { color: colors.ink, fontSize: 21, fontWeight: '900', textAlign: 'center', marginTop: 18 },
  description: { color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8, maxWidth: 320 },
  button: { minHeight: 48, paddingHorizontal: 22, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: 22 },
  buttonText: { color: colors.surface, fontSize: 13, fontWeight: '900' },
});
