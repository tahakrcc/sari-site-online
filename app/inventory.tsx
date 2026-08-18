import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { GuideTarget } from '@/components/tutorial/GuideTargets';

export default function InventoryScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const allVehicles = useAllVehicles();
  const allListings = useAllListings();

  // ── Garaj: Oyuncunun sahip olduğu araçlar
  const ownedVehicles = player.ownedVehicleIds
    .map((id) => allVehicles.find((v) => v.id === id))
    .filter((v) => v !== undefined);

  // Her aracın piyasa değerini hesapla: aynı marka+model aktif ilanlardan ortalama, yoksa araç marketValue
  const vehicleWithMarket = ownedVehicles.map((v) => {
    const similar = allListings.filter(
      (l) => l.brand === v.brand && l.model === v.model && l.id !== v.id,
    );
    const avgPrice =
      similar.length > 0
        ? Math.round(similar.reduce((sum, l) => sum + l.price, 0) / similar.length)
        : v.marketValue;
    return { ...v, estimatedValue: avgPrice };
  });
  const garageTotal = vehicleWithMarket.reduce((sum, v) => sum + v.estimatedValue, 0);

  const grandTotal = garageTotal;
  const categoryTotal = garageTotal;
  const categoryCount = ownedVehicles.length;
  const rows = vehicleWithMarket.map((vehicle) => ({ kind: 'owned' as const, vehicle }));

  return (
    <View style={styles.screen}>
      <MarketHeader title="Envanterim" compact onBack={() => router.back()} />
      <GuideTarget id="inventory.vehicles" style={styles.listGuide}><FlatList
        data={rows}
        keyExtractor={(item) => `owned-${item.vehicle.id}`}
        contentContainerStyle={styles.content}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<><View style={styles.hero}><Text style={styles.heroLabel}>TOPLAM PORTFÖY DEĞERİ</Text><Text style={styles.heroValue}>{formatPrice(grandTotal)}</Text><View style={styles.heroBreakdown}><BreakdownChip label="Garaj" value={garageTotal} count={ownedVehicles.length} /></View></View><View style={styles.tabs}><View style={[styles.tab, styles.tabActive]}><Text style={[styles.tabText, styles.tabTextActive]}>Garaj</Text></View></View><View style={styles.catSummary}><Text style={styles.catCount}>{categoryCount} varlık</Text><Text style={styles.catTotal}>{formatPrice(categoryTotal)}</Text></View></>}
        ListEmptyComponent={<ScreenState kind="empty" compact icon="car" title="Garajın boş" description="Sistem pazarından araç satın alarak garajına ekleyebilirsin." />}
        renderItem={({ item }) => {
          const vehicle = item.vehicle;
          const listing = allListings.find((l) => l.vehicleId === vehicle.id);
          const isListed = Boolean(listing);
          const coverPhoto = listing?.photoUrls?.[0];
          return <View style={styles.card}><Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} detayı`} onPress={() => router.push(`/vehicle/${vehicle.id}`)} style={styles.cardTop}><View style={styles.vehiclePreview}><VehiclePhoto photoUrls={coverPhoto ? [coverPhoto] : vehicle.photoUrls} label={vehicle.categoryLabel} style={styles.previewMedia} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle} numberOfLines={1}>{vehicle.brand} {vehicle.model} {vehicle.trim}</Text><Text style={styles.cardMeta}>{vehicle.year} · {vehicle.categoryLabel}</Text><Text style={styles.cardPrice}>Piyasa: {formatPrice(vehicle.estimatedValue)}</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable><View style={styles.cardActions}>{isListed ? <View style={[styles.cardAction, styles.cardActionFull]}><AppIcon name="verified" size={14} color={colors.success} /><Text style={[styles.cardActionText, { color: colors.success }]}>İlanda</Text></View> : <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} ilan ver`} onPress={() => router.push({ pathname: '/create', params: { vehicleId: vehicle.id } } as any)} style={[styles.cardAction, styles.cardActionFull]}><AppIcon name="document" size={14} color={colors.brandBlue} /><Text style={styles.cardActionText}>İlan Ver</Text></Pressable>}</View></View>;
        }}
      /></GuideTarget>
    </View>
  );
}

function BreakdownChip({ label, value, count }: { label: string; value: number; count: number }) {
  return (
    <View style={styles.bChip}>
      <Text style={styles.bChipLabel}>{label} ({count})</Text>
      <Text style={styles.bChipValue}>{formatPrice(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listGuide: { flex: 1 },
  content: { paddingBottom: spacing.xxxl },

  // Hero
  hero: { padding: spacing.xl, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: colors.surface },
  heroLabel: { color: colors.muted, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  heroValue: { color: colors.brandBlue, fontSize: 28, fontWeight: '800', marginTop: 6 },
  heroBreakdown: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  bChip: { flex: 1, padding: spacing.sm, backgroundColor: '#F5F7FA', borderWidth: 1, borderColor: colors.border },
  bChipLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  bChipValue: { color: colors.ink, fontSize: 12, fontWeight: '800', marginTop: 3 },

  // Tabs
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.brandBlue },
  tabText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: colors.brandBlue },

  // Category Summary
  catSummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: '#F5F7FA', borderBottomWidth: 1, borderBottomColor: colors.border },
  catCount: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  catTotal: { color: colors.brandBlue, fontSize: 13, fontWeight: '800' },

  // Card
  card: { marginHorizontal: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  vehiclePreview: { width: 140, height: 90, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#E9EBEE' },
  previewMedia: { width: '100%', height: '100%' },
  cardCopy: { flex: 1, marginLeft: spacing.md },
  cardTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  cardMeta: { color: colors.muted, fontSize: 11, marginTop: 3 },
  cardPrice: { color: colors.brandBlue, fontSize: 12, fontWeight: '800', marginTop: 4 },
  cardActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  cardAction: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderLeftWidth: 1, borderLeftColor: colors.border },
  cardActionFull: { borderLeftWidth: 0 },
  cardActionText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
});
