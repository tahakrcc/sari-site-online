import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useMemo, useState } from 'react';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, controlSize, radius, shadow, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyGarageConditions, useMyVehiclesPaged } from '@/hooks/useMarketData';
import { GuideTarget } from '@/components/tutorial/GuideTargets';
import { useWithdrawGalleryDeal } from '@/hooks/useWithdrawGalleryDeal';
import { usePlayerStore } from '@/store/player';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

const DAMAGE_FILTERS = ['Tümü', 'Sağlam', 'Hasarlı'] as const;
type DamageFilter = (typeof DAMAGE_FILTERS)[number];

export default function InventoryScreen() {
  const router = useSafeRouter();
  const { auctionId } = useLocalSearchParams<{ auctionId?: string }>();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterBrand, setFilterBrand] = useState('Tümü');
  const [filterDamage, setFilterDamage] = useState<DamageFilter>('Tümü');
  const { busyDealId, withdraw: withdrawGalleryDeal } = useWithdrawGalleryDeal();
  const totalOwnedCount = usePlayerStore((state) => state.player.ownedVehicleCount);
  const capacity = useQuery(api.vehicleOwnership.capacity, {});

  const {
    items: ownedVehicles,
    loadMore,
    canLoadMore,
    isLoadingFirst,
  } = useMyVehiclesPaged(searchQuery, 50);

  const garageConditions = useMyGarageConditions(ownedVehicles.map((vehicle) => vehicle.id));

  const conditionByVehicle = useMemo(
    () => new Map(garageConditions.map((condition) => [condition.gameId, condition])),
    [garageConditions],
  );
  const uniqueBrands = useMemo(
    () => Array.from(new Set(ownedVehicles.map((vehicle) => vehicle.brand))).sort(),
    [ownedVehicles],
  );
  const garageTotal = ownedVehicles.reduce((sum, vehicle) => sum + (vehicle.collectibleOnly ? 0 : vehicle.marketValue), 0);
  const damagedCount = ownedVehicles.filter(
    (vehicle) => conditionByVehicle.get(vehicle.id)?.hasDamage,
  ).length;
  const listedCount = ownedVehicles.filter((vehicle) => vehicle.isListed).length;
  const galleryDealCount = ownedVehicles.filter((vehicle) => vehicle.activeGalleryDeal).length;

  const filteredVehicles = ownedVehicles.filter((vehicle) => {
    if (filterBrand !== 'Tümü' && vehicle.brand !== filterBrand) return false;
    const isDamaged = conditionByVehicle.get(vehicle.id)?.hasDamage ?? false;
    if (filterDamage === 'Hasarlı' && !isDamaged) return false;
    if (filterDamage === 'Sağlam' && isDamaged) return false;
    return true;
  });

  return (
    <ScreenSafeArea keyboardAvoiding style={styles.screen}>
      <MarketHeader title="Envanterim" compact onBack={() => router.back()} />
      <GuideTarget id="inventory.vehicles" style={styles.listGuide}>
        <FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={filteredVehicles}
          keyExtractor={(item) => `owned-${item.id}`}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={(
            <>
              {auctionId && <View style={styles.auctionReturn}><Text style={styles.auctionReturnText}>İlan vererek garajında 1 yer aç.</Text><Pressable onPress={() => router.push(`/auction/${auctionId}` as never)}><Text style={styles.auctionReturnLink}>Açık artırmaya dön ›</Text></Pressable></View>}
              <View style={styles.hero}>
                <View style={styles.heroHeading}>
                  <View>
                    <Text style={styles.heroEyebrow}>GÖRÜNEN ARAÇLARIN DEĞERİ</Text>
                    <Text style={styles.heroValue}>{formatPrice(garageTotal)}</Text>
                  </View>
                  <View style={styles.statsRow}>
                    <GarageStat label="Gösterilen" value={ownedVehicles.length} />
                    <GarageStat label="İlanda" value={listedCount} tone="blue" />
                    <GarageStat label="Teklifte" value={galleryDealCount} tone="gold" />
                    <GarageStat label="Hasarlı" value={damagedCount} tone="danger" />
                  </View>
                </View>
              </View>

              <View style={styles.sectionHeading}>
                <View>
                  <Text style={styles.sectionEyebrow}>GARAJIM</Text>
                  <Text style={styles.sectionTitle}>Araçlarım</Text>
                  {capacity && <Text style={styles.sectionEyebrow}>Garaj: {capacity.used}/{capacity.limit === Number.MAX_SAFE_INTEGER ? '∞' : capacity.limit} · İlandakiler hariç</Text>}
                </View>
                <Text style={styles.sectionCount}>
                  {searchQuery || filterDamage !== 'Tümü' || filterBrand !== 'Tümü'
                    ? filteredVehicles.length
                    : totalOwnedCount}
                </Text>
              </View>

              <View style={styles.filtersPanel}>
                <View style={styles.searchContainer}>
                  <AppIcon name="search" size={18} color={colors.subtle} />
                  <TextInput
                    allowFontScaling
                    style={styles.searchInput}
                    placeholder="Marka veya model ara"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholderTextColor={colors.subtle}
                    returnKeyType="search"
                  />
                  {searchQuery ? (
                    <Pressable
                      accessibilityLabel="Aramayı temizle"
                      hitSlop={10}
                      onPress={() => setSearchQuery('')}
                    >
                      <AppIcon name="close" size={17} color={colors.muted} />
                    </Pressable>
                  ) : null}
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.filterScroller}
                  contentContainerStyle={styles.filterContent}
                >
                  {DAMAGE_FILTERS.map((filter) => (
                    <FilterChip
                      key={filter}
                      label={filter}
                      selected={filterDamage === filter}
                      onPress={() => setFilterDamage(filter)}
                    />
                  ))}
                  <View style={styles.filterDivider} />
                  <FilterChip
                    label="Tüm marka"
                    selected={filterBrand === 'Tümü'}
                    onPress={() => setFilterBrand('Tümü')}
                  />
                  {uniqueBrands.map((brand) => (
                    <FilterChip
                      key={brand}
                      label={brand}
                      selected={filterBrand === brand}
                      onPress={() => setFilterBrand(brand)}
                    />
                  ))}
                </ScrollView>
              </View>
            </>
          )}
          ListEmptyComponent={(
            <View style={styles.emptyCard}>
              {isLoadingFirst ? (
                <>
                  <ActivityIndicator color={colors.brandBlue} />
                  <Text style={styles.emptyTitle}>Garaj hazırlanıyor</Text>
                </>
              ) : (
                <>
                  <View style={styles.emptyIcon}>
                    <AppIcon name={searchQuery ? 'search' : 'car'} size={26} color={colors.brandBlue} />
                  </View>
                  <Text style={styles.emptyTitle}>
                    {searchQuery || filterDamage !== 'Tümü' || filterBrand !== 'Tümü'
                      ? 'Bu filtreye uygun araç yok'
                      : 'Garajın henüz boş'}
                  </Text>
                  <Text style={styles.emptyDescription}>
                    {searchQuery || filterDamage !== 'Tümü' || filterBrand !== 'Tümü'
                      ? 'Aramayı veya filtreleri değiştirerek tekrar deneyebilirsin.'
                      : 'Pazardan satın aldığın araçlar, ilan fotoğraflarıyla birlikte burada görünecek.'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (searchQuery || filterDamage !== 'Tümü' || filterBrand !== 'Tümü') {
                        setSearchQuery('');
                        setFilterDamage('Tümü');
                        setFilterBrand('Tümü');
                      } else {
                        router.push('/listings');
                      }
                    }}
                    style={styles.emptyAction}
                  >
                    <Text style={styles.emptyActionText}>
                      {searchQuery || filterDamage !== 'Tümü' || filterBrand !== 'Tümü' ? 'Filtreleri Temizle' : 'Pazara Git'}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          )}
          ListFooterComponent={canLoadMore ? <ActivityIndicator style={styles.loadMore} color={colors.brandBlue} /> : null}
          onEndReached={() => {
            if (canLoadMore) loadMore(20);
          }}
          onEndReachedThreshold={0.5}
          renderItem={({ item: vehicle }) => {
            const isDamaged = conditionByVehicle.get(vehicle.id)?.hasDamage ?? false;
            const galleryDeal = vehicle.activeGalleryDeal;
            const withdrawing = Boolean(galleryDeal && busyDealId === galleryDeal.id);
            return (
              <View style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${vehicle.brand} ${vehicle.model} detayı`}
                  onPress={() => router.push(`/vehicle/${vehicle.id}`)}
                  style={({ pressed }) => [styles.cardMain, pressed && styles.actionPressed]}
                >
                  <View style={styles.photoWrap}>
                    <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel ?? 'Araç'} compact style={styles.previewMedia} />
                    {!vehicle.collectibleOnly && <View style={[styles.conditionBadge, isDamaged && styles.conditionBadgeDamaged]}>
                      <View style={[styles.conditionDot, isDamaged && styles.conditionDotDamaged]} />
                      <Text style={[styles.conditionText, isDamaged && styles.conditionTextDamaged]}>{isDamaged ? 'Hasarlı' : 'Sağlam'}</Text>
                    </View>}
                    {galleryDeal ? (
                      <View style={styles.galleryDealBadge}>
                        <Text style={styles.galleryDealBadgeText}>GALERİ TEKLİFİNDE</Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{vehicle.brand} {vehicle.model}</Text>
                    <Text style={styles.cardTrim} numberOfLines={1}>{vehicle.trim} · {vehicle.categoryLabel ?? 'Araç'}</Text>
                    {vehicle.collectibleOnly ? <Text style={styles.cardPrice}>Koleksiyonluk · {vehicle.serialNumber}</Text> : <><View style={styles.metaRow}>
                      <Text style={styles.metaText}>{vehicle.year}</Text>
                      <Text style={styles.metaDot}>·</Text>
                      <Text style={styles.metaText}>{new Intl.NumberFormat('tr-TR').format(vehicle.mileage)} km</Text>
                    </View>
                    <Text style={styles.cardPrice}>{formatPrice(vehicle.marketValue)}</Text></>}
                    {galleryDeal ? (
                      <Text style={styles.galleryDealMeta} numberOfLines={1}>
                        {galleryDeal.galleryName} · {galleryDeal.status === 'countered' ? 'Karşı teklif var' : 'Yanıt bekleniyor'}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.cardChevron}><AppIcon name="right" size={14} color={colors.subtle} /></View>
                </Pressable>

                {vehicle.collectibleOnly ? null : vehicle.isListed ? (
                  <View style={styles.listedAction}>
                    <AppIcon name="verified" size={14} color={colors.success} />
                    <Text style={styles.listedActionText}>İLANDA</Text>
                  </View>
                ) : galleryDeal ? (
                  <View style={styles.galleryDealActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Galeri teklifini gör"
                      onPress={() => router.push(`/gallery/deal/${galleryDeal.id}`)}
                      style={({ pressed }) => [styles.galleryDealAction, pressed && styles.actionPressed]}
                    >
                      <AppIcon name="document" size={14} color={colors.brandBlue} />
                      <Text style={styles.galleryDealActionText}>TEKLİFİ GÖR</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Galeri teklifini geri çek"
                      disabled={withdrawing}
                      onPress={() => withdrawGalleryDeal(galleryDeal)}
                      style={({ pressed }) => [styles.galleryDealAction, styles.galleryDealWithdraw, withdrawing && styles.actionDisabled, pressed && styles.actionPressed]}
                    >
                      <AppIcon name="close" size={14} color={colors.danger} />
                      <Text style={styles.galleryDealWithdrawText}>{withdrawing ? 'BEKLE…' : 'GERİ ÇEK'}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.saleActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${vehicle.brand} ${vehicle.model} ilan ver`}
                      onPress={() => router.push({ pathname: '/create', params: { vehicleId: vehicle.id } } as never)}
                      style={({ pressed }) => [styles.listAction, pressed && styles.actionPressed]}
                    >
                      <Text style={styles.listActionText}>İLAN VER</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${vehicle.brand} ${vehicle.model} hızlı sat`}
                      onPress={() => router.push(`/vehicle/quick-sell/${vehicle.id}`)}
                      style={({ pressed }) => [styles.quickSellAction, pressed && styles.actionPressed]}
                    >
                      <Text style={styles.quickSellActionText}>HIZLI SAT</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          }}
        />
      </GuideTarget>
    </ScreenSafeArea>
  );
}

function GarageStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'blue' | 'gold' | 'danger';
}) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, tone === 'blue' && styles.statBlue, tone === 'gold' && styles.statGold, tone === 'danger' && styles.statDanger]}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.filterChip, selected && styles.filterChipActive, pressed && styles.actionPressed]}
    >
      <Text style={[styles.filterChipText, selected && styles.filterChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  auctionReturn: { backgroundColor: '#E8F3F8', borderWidth: 1, borderColor: colors.brandBlue, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.md },
  auctionReturnText: { color: colors.ink, fontWeight: '800' }, auctionReturnLink: { color: colors.brandBlue, fontWeight: '900' },
  listGuide: { flex: 1 },
  content: { paddingBottom: 44 },

  hero: {
    backgroundColor: colors.ink,
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  heroHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroEyebrow: { color: '#AEB3B7', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  heroValue: { color: colors.surface, fontSize: 22, lineHeight: 27, fontWeight: '900', marginTop: 1, fontVariant: ['tabular-nums'] },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stat: { minWidth: 48, minHeight: 42, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: '#2A2A2A' },
  statValue: { color: colors.surface, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statBlue: { color: '#74BCE3' },
  statGold: { color: colors.primary },
  statDanger: { color: '#F08A8A' },
  statLabel: { color: '#B8B8B8', fontSize: 8, fontWeight: '700', marginTop: 1 },

  sectionHeading: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionEyebrow: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  sectionTitle: { color: colors.ink, fontSize: 16, lineHeight: 20, fontWeight: '900' },
  sectionCount: {
    minWidth: 30,
    height: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    textAlign: 'center',
    textAlignVertical: 'center',
    overflow: 'hidden',
    color: colors.ink,
    backgroundColor: colors.primary,
    fontSize: 11,
    lineHeight: 24,
    fontWeight: '900',
  },

  filtersPanel: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    minHeight: 42,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  searchInput: { flex: 1, marginHorizontal: spacing.sm, fontSize: 13, color: colors.ink, paddingVertical: 0 },
  filterScroller: { flexGrow: 0, maxHeight: 48 },
  filterContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
    alignItems: 'center',
  },
  filterDivider: { width: 1, height: 24, marginHorizontal: 3, backgroundColor: colors.border },
  filterChip: {
    minHeight: 32,
    paddingHorizontal: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  filterChipText: { fontSize: 10, color: colors.muted, fontWeight: '700' },
  filterChipTextActive: { color: colors.surface, fontWeight: '900' },

  emptyCard: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    minHeight: 220,
    padding: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    ...shadow,
  },
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.infoSoft,
    marginBottom: spacing.md,
  },
  emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: spacing.sm, textAlign: 'center' },
  emptyDescription: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 290,
  },
  emptyAction: {
    minHeight: controlSize.touch,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  emptyActionText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  loadMore: { paddingVertical: spacing.xl },

  card: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    minHeight: 104,
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    ...shadow,
  },
  cardMain: { flex: 1, minWidth: 0, height: 104, flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  photoWrap: { position: 'relative', width: 106, height: 88, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: '#E8EBED' },
  previewMedia: { width: '100%', height: '100%' },
  conditionBadge: {
    position: 'absolute',
    left: spacing.xs,
    top: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 19,
    paddingHorizontal: 5,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(232,245,239,0.96)',
  },
  conditionBadgeDamaged: { backgroundColor: '#FFF1F1' },
  conditionDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  conditionDotDamaged: { backgroundColor: colors.danger },
  conditionText: { color: colors.success, fontSize: 7, fontWeight: '900' },
  conditionTextDamaged: { color: colors.danger },
  galleryDealBadge: { position: 'absolute', left: spacing.xs, bottom: spacing.xs, minHeight: 19, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: 'rgba(255,249,226,0.96)' },
  galleryDealBadgeText: { color: colors.primaryDark, fontSize: 6, fontWeight: '900' },
  cardBody: { flex: 1, minWidth: 0, justifyContent: 'center', paddingLeft: spacing.sm },
  cardTitle: { color: colors.ink, fontSize: 13, lineHeight: 17, fontWeight: '900' },
  cardTrim: { color: colors.muted, fontSize: 10, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  metaText: { color: colors.subtle, fontSize: 9, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metaDot: { color: colors.subtle, fontSize: 9, paddingHorizontal: spacing.xs },
  cardPrice: { color: colors.brandBlue, fontSize: 15, fontWeight: '900', marginTop: spacing.xs, fontVariant: ['tabular-nums'] },
  galleryDealMeta: { color: colors.primaryDark, fontSize: 8, fontWeight: '800', marginTop: 2 },
  cardChevron: { width: 16, alignItems: 'center', justifyContent: 'center' },
  listAction: {
    width: '100%',
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  listActionText: { color: colors.ink, fontSize: 9, fontWeight: '900' },
  saleActions: { width: 96, height: 104, borderLeftWidth: 1, borderLeftColor: colors.border },
  quickSellAction: { width: '100%', height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  quickSellActionText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  listedAction: {
    width: 76,
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    backgroundColor: colors.successSoft,
  },
  listedActionText: { color: colors.success, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  galleryDealActions: { width: 82, borderLeftWidth: 1, borderLeftColor: '#E7D98F', backgroundColor: '#FFFDF4' },
  galleryDealAction: { flex: 1, gap: 3, alignItems: 'center', justifyContent: 'center' },
  galleryDealWithdraw: { borderTopWidth: 1, borderTopColor: '#E7D98F' },
  galleryDealActionText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  galleryDealWithdrawText: { color: colors.danger, fontSize: 7, fontWeight: '900' },
  actionDisabled: { opacity: 0.5 },
  actionPressed: { opacity: 0.72 },
});
