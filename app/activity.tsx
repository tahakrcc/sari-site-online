import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMarketActivity } from '@/hooks/useMarketActivity';
import { formatRelativeTime } from '@/lib/dateTime';

export default function MarketActivityScreen() {
  const router = useRouter();
  const activity = useMarketActivity();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Canlı Piyasa" compact onBack={() => router.back()} />
      <View style={styles.status}><View style={styles.dot} /><Text style={styles.statusTitle}>CANLI AKIŞ</Text><Text style={styles.statusMeta}>Yalnızca gerçek oyun işlemleri</Text></View>
      <ScrollView contentContainerStyle={styles.content}>
        {activity.map((item) => (
          <Pressable accessibilityLabel={`${item.text} aracını aç`} key={item.id} onPress={() => router.push(`/vehicle/${item.vehicleId}`)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <View style={[styles.icon, item.type === 'sale' ? styles.saleIcon : styles.listingIcon]}><AppIcon name={item.type === 'sale' ? 'verified' : item.type === 'auction' ? 'bell' : 'document'} size={18} color={item.type === 'sale' ? colors.success : item.type === 'auction' ? colors.primaryDark : colors.brandBlue} /></View>
            <View style={styles.copy}><View style={styles.titleRow}><Text style={[styles.accent, item.type === 'listing' && styles.listingAccent]}>{item.accent}</Text><Text style={styles.time}>{formatRelativeTime(Date.parse(item.occurredAt), now)}</Text></View><Text style={styles.text}>{item.text}</Text><Text style={styles.price}>{formatPrice(item.price)}</Text></View>
            <AppIcon name="right" size={14} color={colors.subtle} />
          </Pressable>
        ))}
        {activity.length === 0 && <View style={styles.empty}><AppIcon name="document" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Henüz piyasa hareketi yok</Text><Text style={styles.emptyText}>Bir araç satın alındığında veya uygulama içinden yeni ilan yayınlandığında canlı akış burada başlayacak.</Text></View>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  status: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.danger, marginRight: 7 },
  statusTitle: { color: colors.ink, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  statusMeta: { flex: 1, color: colors.subtle, fontSize: 8, textAlign: 'right' },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  card: { minHeight: 92, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pressed: { opacity: 0.65 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  saleIcon: { borderColor: '#B8DCCC', backgroundColor: colors.successSoft },
  listingIcon: { borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  copy: { flex: 1, marginHorizontal: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  accent: { flex: 1, color: colors.success, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  listingAccent: { color: colors.brandBlue },
  time: { color: colors.subtle, fontSize: 8 },
  text: { color: colors.text, fontSize: 10, fontWeight: '700', marginTop: 5 },
  price: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: 5 },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 5 },
});
