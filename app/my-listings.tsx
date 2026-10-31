import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { memo } from 'react';
import { useSafeRouter } from '@/lib/navigation';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useListingMutations, useMyActiveListingCounts, useMyGalleryDeals, useMyListingsPaged } from '@/hooks/api';
import { useAdPromotionStatus } from '@/hooks/api/useAds';
import { isUnlimitedPromotionRights } from '@/shared/economyPrivileges';
import { notifyActionError } from '@/lib/errors';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { isListingPromoted, promotionRemainingLabel } from '@/lib/promotion';
import { useWithdrawGalleryDeal } from '@/hooks/useWithdrawGalleryDeal';

function confirmAction(title: string, message: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Kaldır', style: 'destructive', onPress: onConfirm },
  ]);
}

// Geri sayım/rozet saniyelik saati YALNIZ bu küçük yaprak bileşenlerde okur; böylece
// saat her tık attığında tüm İlanlarım ekranı değil, sadece bu düğümler yeniden çizilir.
const PromotionBadge = memo(function PromotionBadge({ expiresAt, featured }: { expiresAt?: string | null; featured?: boolean }) {
  const now = useSecondNow();
  if (!isListingPromoted({ promotionExpiresAt: expiresAt, featured }, now)) return null;
  return <View style={styles.badge}><Text style={styles.badgeText}>ÖNE ÇIKAN</Text></View>;
});

const PromotionCountdown = memo(function PromotionCountdown({ expiresAt }: { expiresAt?: string | null }) {
  const now = useSecondNow();
  const remaining = promotionRemainingLabel(expiresAt, now);
  if (!remaining) return null;
  return <Text style={styles.promotionTimer}>Kalan süre · {remaining}</Text>;
});

export default function MyListingsScreen() {
  const router = useSafeRouter();
  const listingsState = useMyListingsPaged();
  const listings = listingsState.items;
  const listingCounts = useMyActiveListingCounts();
  const galleryDealsState = useMyGalleryDeals();
  const pendingGalleryDeals = galleryDealsState.items.filter(
    (deal) => deal.initiatedBy === 'seller' && (deal.status === 'pending' || deal.status === 'countered'),
  );
  const { removeListing: remove } = useListingMutations();
  const { busyDealId, withdraw: withdrawGalleryDeal } = useWithdrawGalleryDeal();
  const adStatus = useAdPromotionStatus();

  const onRemove = (gameId: string) =>
    confirmAction('İlanı kaldır', 'İlan piyasadan kaldırılacak.', () => {
      remove({ gameId }).catch((error) => notifyActionError('İlan kaldırılamadı', error));
    });

  type Row = { kind: 'deal'; value: (typeof pendingGalleryDeals)[number] } | { kind: 'listing'; value: (typeof listings)[number] };
  const sections: { kind: 'deal' | 'listing'; data: Row[] }[] = [
    { kind: 'deal', data: pendingGalleryDeals.map(value => ({ kind: 'deal', value })) },
    { kind: 'listing', data: listings.map(value => ({ kind: 'listing', value })) },
  ];
  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'deal') {
      const deal = item.value;
      const currentPrice = deal.status === 'countered' ? (deal.counterPrice ?? deal.price) : deal.price;
      const currentRate = deal.status === 'countered'
        ? (deal.counterCommissionRate ?? deal.commissionRate)
        : deal.commissionRate;
      const busy = busyDealId === deal.id;
      return (
        <View key={deal.id} style={styles.galleryDealCard}>
          <Pressable accessibilityLabel={`${deal.galleryName} galeri talebini aç`} onPress={() => router.push(`/gallery/deal/${deal.id}`)} style={styles.galleryDealMain}>
            <View style={styles.galleryDealIcon}><AppIcon name="car" size={19} color={colors.brandBlue} /></View>
            <View style={styles.galleryDealCopy}>
              <View style={styles.galleryDealTitleRow}>
                <Text style={styles.galleryDealTitle} numberOfLines={1}>{deal.galleryName}</Text>
                <Text style={styles.galleryDealStatus}>{deal.status === 'countered' ? 'KARŞI TEKLİF' : 'BEKLİYOR'}</Text>
              </View>
              <Text style={styles.galleryDealVehicle}>{deal.vehicleGameId}</Text>
              <Text style={styles.galleryDealPrice}>
                {formatPrice(currentPrice)}
                {deal.mode === 'consignment' ? ` · %${Math.round((currentRate ?? 0) * 100)} komisyon` : ' · Doğrudan satış'}
              </Text>
              {deal.mode === 'consignment' ? <Text style={styles.galleryDealFee}>Geri çekme bedeli: {formatPrice(deal.cancellationFee)}</Text> : null}
            </View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
          <View style={styles.galleryDealActions}>
            <Pressable accessibilityLabel="Galeri talebinin ayrıntılarını aç" onPress={() => router.push(`/gallery/deal/${deal.id}`)} style={styles.galleryDealAction}>
              <Text style={styles.galleryDealActionText}>DETAYI GÖR</Text>
            </Pressable>
            <Pressable accessibilityLabel="Galeri talebini geri çek" disabled={Boolean(busyDealId)} onPress={() => withdrawGalleryDeal(deal)} style={[styles.galleryDealAction, styles.galleryDealWithdraw, busyDealId && styles.actionDisabled]}>
              <Text style={styles.galleryDealWithdrawText}>{busy ? 'GERİ ÇEKİLİYOR…' : 'GERİ ÇEK'}</Text>
            </Pressable>
          </View>
        </View>
      );

    }
    const listing = item.value;
    return (
      <View key={listing.id} style={styles.card}>
        <Pressable accessibilityLabel={`${listing.title ?? `${listing.brand} ${listing.model}`} ilanını aç`} onPress={() => router.push(`/listing/${listing.id}`)} style={styles.cardTop}>
          <View style={styles.thumb}>
            <VehiclePhoto photoUrls={listing.photoUrls} model3d={listing.model3d} label={listing.categoryLabel} style={styles.thumbImage} />
          </View>
          <View style={styles.copy}>
            <View style={styles.titleRow}><Text style={styles.title} numberOfLines={1}>{listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`}</Text><PromotionBadge expiresAt={listing.promotionExpiresAt} featured={listing.featured} /></View>
            <Text style={styles.meta}>{listing.year} · {listing.vehicleId}</Text>
            <Text style={styles.price}>{formatPrice(listing.price)}</Text>
            {listing.promotionExpiresAt ? <PromotionCountdown expiresAt={listing.promotionExpiresAt} /> : null}
          </View>
          <AppIcon name="right" size={15} color={colors.subtle} />
        </Pressable>
        <View style={styles.actions}>
          <Pressable accessibilityLabel="İlan fiyatını yönet" onPress={() => router.push(listing.isConsignment ? `/listing/edit/${listing.id}` : `/price-alert/${listing.id}`)} style={styles.action}><AppIcon name="document" size={15} color={colors.brandBlue} /><Text style={styles.actionText}>Fiyatı Yönet</Text></Pressable>
          <Pressable
            accessibilityLabel="Öne çıkarma yöntemini seç"
            onPress={() => router.push({ pathname: '/promote-listing', params: { listingId: listing.id } })}
            style={[styles.action, styles.actionMid]}
          >
            <AppIcon name="rare" size={15} color={colors.primaryDark} />
            <Text style={styles.actionText}>Öne Çıkar</Text>
          </Pressable>
          <Pressable accessibilityLabel="İlanı kaldır" onPress={() => onRemove(listing.id)} style={styles.action}><AppIcon name="warning" size={15} color={colors.danger} /><Text style={[styles.actionText, { color: colors.danger }]}>Kaldır</Text></Pressable>
        </View>
      </View>
    );

  };
  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="İlanlarım" compact onBack={() => router.back()} />
      <SectionList<Row, { kind: 'deal' | 'listing' }>
        sections={sections}
        keyExtractor={item => `${item.kind}:${item.value.id}`}
        renderItem={renderRow}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        ListHeaderComponent={<View style={styles.listGroup}>
        <View style={styles.summary}><Text style={styles.summaryValue}>{listingCounts?.total ?? '—'}</Text><Text style={styles.summaryText}>aktif ilanın</Text></View>
        <View style={styles.quota}>
          <View style={styles.quotaItem}>
            <AppIcon name="rare" size={14} color={colors.primaryDark} />
            <Text style={styles.quotaLabel}>Reklam videosu hakkı</Text>
            <Text style={styles.quotaValue}>{adStatus ? `${adStatus.remainingToday} / ${adStatus.dailyLimit}` : '—'}</Text>
            <Text style={styles.quotaHint}>bugün kalan</Text>
          </View>
          <View style={styles.quotaDivider} />
          <View style={styles.quotaItem}>
            <AppIcon name="gift" size={14} color={colors.brandBlue} />
            <Text style={styles.quotaLabel}>Öne çıkarma hakkı</Text>
            <Text style={styles.quotaValue}>{adStatus ? (isUnlimitedPromotionRights(adStatus.availablePackageRights) ? 'Sınırsız' : adStatus.availablePackageRights) : '—'}</Text>
            <Text style={styles.quotaHint}>paketten kalan</Text>
          </View>
        </View>

        </View>}
        renderSectionHeader={({ section }) => section.kind === 'deal' ? (<>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Bekleyen Galeri Talepleri</Text>
            <Text style={styles.sectionHint}>Gönderdiğin satış ve konsinye taleplerini buradan takip et.</Text>
          </View>
          <Text style={styles.sectionCount}>{pendingGalleryDeals.length}</Text>
        </View>
        </>) : (<>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Aktif İlanlarım</Text>
            <Text style={styles.sectionHint}>Yayındaki ilanlarının fiyat ve tanıtım ayarları.</Text>
          </View>
          <Text style={styles.sectionCount}>{listingCounts?.total ?? '—'}</Text>
        </View>
        </>)}
        renderSectionFooter={({ section }) => section.kind === 'deal' ? (<View style={styles.listGroup}>
{galleryDealsState.isLoading ? (
          <View style={styles.galleryEmpty}><Text style={styles.galleryEmptyText}>Galeri talepleri yükleniyor…</Text></View>
        ) : pendingGalleryDeals.length === 0 ? (
          <View style={styles.galleryEmpty}><Text style={styles.galleryEmptyText}>Bekleyen galeri talebin yok.</Text></View>
        ) : null}
        {galleryDealsState.canLoadMore ? (
          <Pressable accessibilityLabel="Daha eski galeri taleplerini yükle" disabled={galleryDealsState.isLoadingMore} onPress={galleryDealsState.loadMore} style={styles.loadMore}>
            <Text style={styles.loadMoreText}>{galleryDealsState.isLoadingMore ? 'YÜKLENİYOR…' : 'DAHA FAZLA TALEP YÜKLE'}</Text>
          </Pressable>
        ) : null}

        </View>) : (<View style={styles.listGroup}>
          {listingsState.isLoading ? <View style={styles.empty}><Text style={styles.emptyText}>İlanların yükleniyor…</Text></View> : null}
        {listingsState.canLoadMore ? (
          <Pressable accessibilityLabel="Daha fazla aktif ilan yükle" disabled={listingsState.isLoadingMore} onPress={listingsState.loadMore} style={styles.loadMore}>
            <Text style={styles.loadMoreText}>{listingsState.isLoadingMore ? 'YÜKLENİYOR…' : 'DAHA FAZLA İLAN YÜKLE'}</Text>
          </Pressable>
        ) : null}
        {!listingsState.isLoading && listings.length === 0 && <View style={styles.empty}><AppIcon name="document" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Aktif ilanın yok</Text><Text style={styles.emptyText}>İlan Ver sekmesinden aracını satışa çıkarabilirsin.</Text></View>}
        </View>)}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listGroup: { gap: spacing.sm },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  summary: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface },
  summaryValue: { color: colors.brandBlue, fontSize: 22, fontWeight: '800' }, summaryText: { color: colors.muted, fontSize: 9 },
  quota: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quotaItem: { flex: 1, alignItems: 'center', gap: 3 },
  quotaDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border },
  quotaLabel: { color: colors.muted, fontSize: 8, fontWeight: '800' },
  quotaValue: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  quotaHint: { color: colors.subtle, fontSize: 7 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md, marginBottom: 2 },
  sectionTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  sectionHint: { color: colors.muted, fontSize: 8, marginTop: 3 },
  sectionCount: { minWidth: 28, minHeight: 28, textAlign: 'center', textAlignVertical: 'center', color: colors.brandBlue, fontSize: 11, fontWeight: '900', backgroundColor: '#E8F4FA' },
  galleryEmpty: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  galleryEmptyText: { color: colors.muted, fontSize: 9, textAlign: 'center' },
  galleryDealCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  galleryDealMain: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  galleryDealIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF7FB' },
  galleryDealCopy: { flex: 1, marginHorizontal: spacing.md },
  galleryDealTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  galleryDealTitle: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '900' },
  galleryDealStatus: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  galleryDealVehicle: { color: colors.muted, fontSize: 8, marginTop: 3 },
  galleryDealPrice: { color: colors.ink, fontSize: 11, fontWeight: '800', marginTop: 5 },
  galleryDealFee: { color: colors.danger, fontSize: 8, fontWeight: '700', marginTop: 4 },
  galleryDealActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  galleryDealAction: { paddingVertical: 8, flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  galleryDealWithdraw: { borderLeftWidth: 1, borderLeftColor: colors.border },
  galleryDealActionText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  galleryDealWithdrawText: { color: colors.danger, fontSize: 8, fontWeight: '900' },
  loadMore: { paddingVertical: 8, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  loadMoreText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  thumb: { width: 116, height: 94, overflow: 'hidden', backgroundColor: '#E9EBEE' },
  thumbImage: { width: '100%', height: '100%' },
  copy: { flex: 1, marginLeft: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '800' },
  badge: { paddingHorizontal: 5, paddingVertical: 3, backgroundColor: colors.primary },
  badgeText: { color: colors.ink, fontSize: 6, fontWeight: '900' },
  meta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  price: { color: colors.brandBlue, fontSize: 14, fontWeight: '900', marginTop: 5 },
  promotionTimer: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', marginTop: 4, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.border },
  action: { paddingVertical: 8, flex: 1, flexBasis: 100, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  actionDisabled: { opacity: 0.5 },
  actionText: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  actionTextDisabled: { color: colors.subtle },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
});
