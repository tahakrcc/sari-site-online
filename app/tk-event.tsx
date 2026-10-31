import { ScrollView, StyleSheet } from 'react-native';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { WeeklyBrandHunt } from '@/components/missions/WeeklyBrandHunt';
import { useSafeRouter } from '@/lib/navigation';
import { colors, spacing } from '@/constants/theme';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export default function TkEventScreen() {
  const router = useSafeRouter();
  const features = useQuery(api.releaseFeatures.publicState, {});
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="TK Jetonu Etkinliği" compact onBack={() => router.back()} />
    {features?.tkEvent ? <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <WeeklyBrandHunt />
    </ScrollView> : <Text style={{ padding: spacing.lg }}>{features === undefined ? 'Durum kontrol ediliyor…' : 'TK Etkinliği henüz açılmadı.'}</Text>}
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
});
