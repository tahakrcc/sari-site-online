import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View, TextInput, ScrollView } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useState } from 'react';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing, radius } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyVehiclesPaged, useMyGarageConditions } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { GuideTarget } from '@/components/tutorial/GuideTargets';

export default function InventoryScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const [searchQuery, setSearchQuery] = useState('');

  const { items: ownedVehicles, loadMore, canLoadMore } = useMyVehiclesPaged(searchQuery);

  const garageConditions = useMyGarageConditions(ownedVehicles.map((vehicle) => vehicle.id));


  const [filterBrand, setFilterBrand] = useState('Tümü');
  const [filterDamage, setFilterDamage] = useState('Tümü');

  const uniqueBrands = Array.from(new Set(ownedVehicles.map((v) => v.brand))).sort();

  const garageTotal = ownedVehicles.reduce((sum, v) => sum + v.marketValue, 0);
  const grandTotal = garageTotal;
  const categoryTotal = garageTotal;
  const categoryCount = ownedVehicles.length;

  const filteredVehicles = ownedVehicles.filter((v) => {
    if (filterBrand !== 'Tümü' && v.brand !== filterBrand) return false;

    if (filterDamage !== 'Tümü') {
      const cond = garageConditions.find(c => c.gameId === v.id);
      const isDamaged = cond ? cond.hasDamage : false;
      if (filterDamage === 'Hasarlı' && !isDamaged) return false;
      if (filterDamage === 'Sağlam' && isDamaged) return false;
    }

    if (!searchQuery) return true;
    const lowerQuery = searchQuery.toLowerCase();
    return (
      v.brand.toLowerCase().includes(lowerQuery) ||
      v.model.toLowerCase().includes(lowerQuery) ||
      (v.categoryLabel ?? '').toLowerCase().includes(lowerQuery)
    );
  });
  return (
    <View style={styles.screen}>
      <MarketHeader title="Envanterim" compact onBack={() => router.back()} />
      <GuideTarget id="inventory.vehicles" style={styles.listGuide}><FlatList
        data={filteredVehicles}
        keyExtractor={(item) => `owned-${item.id}`}
        contentContainerStyle={styles.content}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<><View style={styles.hero}><Text style={styles.heroLabel}>TOPLAM PORTFÖY DEĞERİ</Text><Text style={styles.heroValue}>{formatPrice(grandTotal)}</Text><View style={styles.heroBreakdown}><BreakdownChip label="Garaj" value={garageTotal} count={ownedVehicles.length} /></View></View><View style={styles.tabs}><View style={[styles.tab, styles.tabActive]}><Text style={[styles.tabText, styles.tabTextActive]}>Garaj</Text></View></View><View style={styles.catSummary}><Text style={styles.catCount}>{categoryCount} varlık</Text><Text style={styles.catTotal}>{formatPrice(categoryTotal)}</Text></View>
        <View style={styles.searchContainer}>
          <AppIcon name="search" size={16} color={colors.subtle} />
          <TextInput
            style={styles.searchInput}
            placeholder="Marka, model veya kategori ara..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={colors.subtle}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs }}>
          <Pressable onPress={() => setFilterDamage('Tümü')} style={[styles.filterChip, filterDamage === 'Tümü' && styles.filterChipActive]}><Text style={[styles.filterChipText, filterDamage === 'Tümü' && styles.filterChipTextActive]}>Tümü</Text></Pressable>
          <Pressable onPress={() => setFilterDamage('Sağlam')} style={[styles.filterChip, filterDamage === 'Sağlam' && styles.filterChipActive]}><Text style={[styles.filterChipText, filterDamage === 'Sağlam' && styles.filterChipTextActive]}>Sağlam</Text></Pressable>
          <Pressable onPress={() => setFilterDamage('Hasarlı')} style={[styles.filterChip, filterDamage === 'Hasarlı' && styles.filterChipActive]}><Text style={[styles.filterChipText, filterDamage === 'Hasarlı' && styles.filterChipTextActive]}>Hasarlı</Text></Pressable>
          <View style={{ width: 1, backgroundColor: colors.border, marginHorizontal: spacing.xs }} />
          <Pressable onPress={() => setFilterBrand('Tümü')} style={[styles.filterChip, filterBrand === 'Tümü' && styles.filterChipActive]}><Text style={[styles.filterChipText, filterBrand === 'Tümü' && styles.filterChipTextActive]}>Tüm Markalar</Text></Pressable>
          {uniqueBrands.map((brand) => (
            <Pressable key={brand} onPress={() => setFilterBrand(brand)} style={[styles.filterChip, filterBrand === brand && styles.filterChipActive]}><Text style={[styles.filterChipText, filterBrand === brand && styles.filterChipTextActive]}>{brand}</Text></Pressable>
          ))}
        </ScrollView>
        </>}
        ListEmptyComponent={<ScreenState kind="empty" compact icon="car" title={searchQuery ? "Sonuç bulunamadı" : "Garajın boş"} description={searchQuery ? "Arama kriterlerinize uygun araç bulunamadı." : "Sistem pazarından araç satın alarak garajına ekleyebilirsin."} />}
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        renderItem={({ item: vehicle }) => {
          const isListed = vehicle.isListed;
          const coverPhoto = vehicle.photoUrls?.[0];
          return <View style={styles.card}><Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} detayı`} onPress={() => router.push(`/vehicle/${vehicle.id}`)} style={styles.cardTop}><View style={styles.vehiclePreview}><VehiclePhoto photoUrls={coverPhoto ? [coverPhoto] : vehicle.photoUrls} label={vehicle.categoryLabel} style={styles.previewMedia} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle} numberOfLines={1}>{vehicle.brand} {vehicle.model} {vehicle.trim}</Text><Text style={styles.cardMeta}>{vehicle.year} · {vehicle.categoryLabel}</Text><Text style={styles.cardPrice}>Piyasa: {formatPrice(vehicle.marketValue)}</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable><View style={styles.cardActions}>{isListed ? <View style={[styles.cardAction, styles.cardActionFull]}><AppIcon name="verified" size={14} color={colors.success} /><Text style={[styles.cardActionText, { color: colors.success }]}>İlanda</Text></View> : <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} ilan ver`} onPress={() => router.push({ pathname: '/create', params: { vehicleId: vehicle.id } } as any)} style={[styles.cardAction, styles.cardActionFull]}><AppIcon name="document" size={14} color={colors.brandBlue} /><Text style={styles.cardActionText}>İlan Ver</Text></Pressable>}</View></View>;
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
  bChipLabel: { color: colors.subtle, fontSize: 11 },
  bChipValue: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  filterChipText: { fontSize: 13, color: colors.subtle },
  filterChipTextActive: { color: '#fff', fontWeight: '500' },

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

  // Search
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, marginHorizontal: spacing.md, marginTop: spacing.md, paddingHorizontal: spacing.md, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, marginLeft: spacing.sm, fontSize: 13, color: colors.ink },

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
