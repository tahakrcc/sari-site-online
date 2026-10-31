import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyReviewForTransaction, useMyTransactions, useReviewMutations } from '@/hooks/api';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { canBuyerReviewSeller, canSellerRequestReview } from '@/shared/reviewEligibility';

export default function ReviewsScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const transactionState = useMyTransactions();
  const { requestReview } = useReviewMutations();
  const [busyId, setBusyId] = useState('');
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const transactions = transactionState.items.filter((transaction) =>
    canBuyerReviewSeller(transaction, player.id) ||
    canSellerRequestReview(transaction, player.id));
  const vehicles = useVehiclesByIdsBatch(transactions.map((transaction) => transaction.vehicleGameId));

  return <ScreenSafeArea style={styles.screen}><MarketHeader title="İşlem Değerlendirmeleri" compact onBack={() => router.back()} /><FlatList
    data={transactions}
    keyExtractor={item => item.id}
    initialNumToRender={8}
    maxToRenderPerBatch={8}
    windowSize={5}
    contentContainerStyle={styles.content}
    ListHeaderComponent={<>
    <View style={styles.summary}><Text style={styles.summaryValue}>{player.reputation.rating.toFixed(1)} / 5</Text><Text style={styles.stars}>{ratingStars(player.reputation.rating)}</Text><Text style={styles.summaryText}>{player.reputation.reviewCount} değerlendirme · Seviye puanından bağımsız itibar</Text></View>
    <Text style={styles.sectionTitle}>Tamamlanan İşlemler</Text>
    </>}
    renderItem={({ item: transaction }) => {
      const vehicle = vehicles.find((item) => item.id === transaction.vehicleGameId);
      const buyerView = transaction.buyerId === player.id;
      const otherName = buyerView ? transaction.sellerName : transaction.buyerName;
      const requested = Boolean(transaction.reviewRequestedAt) || requestedIds.includes(transaction.id);
      return <View key={transaction.id} style={styles.card}>
        <View style={styles.photo}>{vehicle ? <VehiclePhoto photoUrls={vehicle.photoUrls} label={`${vehicle.brand} ${vehicle.model}`} style={styles.photoImage} /> : <AppIcon name="car" size={22} color={colors.brandBlue} />}</View>
        <View style={styles.copy}><Text style={styles.name}>{vehicle ? `${vehicle.brand} ${vehicle.model}` : transaction.vehicleTitle ?? transaction.vehicleGameId} · {otherName}</Text><Text style={styles.meta}>{formatPrice(transaction.price)}</Text></View>
        {buyerView ? <ReviewButton transactionId={transaction.id} onPress={() => router.navigate(`/review/${transaction.id}`)} />
          : <Pressable disabled={requested || busyId === transaction.id} onPress={() => {
            setBusyId(transaction.id);
            void requestReview({ transactionId: transaction.id as any })
              .then(() => setRequestedIds((ids) => [...ids, transaction.id]))
              .catch(() => Alert.alert('İstek gönderilemedi', 'Puanlama isteği gönderilirken bir sorun oluştu. Lütfen tekrar dene.'))
              .finally(() => setBusyId(''));
          }} style={styles.pending}><Text style={[styles.pendingText, requested && styles.doneText]}>{requested ? 'İSTEK GÖNDERİLDİ' : busyId === transaction.id ? 'GÖNDERİLİYOR' : 'PUANLAMA İSTE'}</Text></Pressable>}
      </View>;
    }}
    ListEmptyComponent={ <View style={styles.empty}><Text style={styles.emptyTitle}>Tamamlanan işlem yok</Text><Text style={styles.emptyText}>Oyuncularla tamamlanan alım ve satışlar burada görünür.</Text></View>}
    ListFooterComponent={transactionState.canLoadMore ? <Pressable onPress={transactionState.loadMore} style={styles.empty}><Text style={styles.emptyTitle}>Daha Fazla Yükle</Text></Pressable> : null}
  /></ScreenSafeArea>;
}

function ReviewButton({ transactionId, onPress }: { transactionId: string; onPress: () => void }) {
  const reviewed = useMyReviewForTransaction(transactionId);
  // Do not offer a duplicate review while the targeted lookup is still loading.
  const ready = reviewed === false;
  return <Pressable disabled={!ready} onPress={() => ready && onPress()} style={styles.pending}>
    <Text style={[styles.pendingText, reviewed && styles.doneText]}>{reviewed === undefined ? 'KONTROL EDİLİYOR' : reviewed ? 'GÖNDERİLDİ' : 'PUANLA'}</Text>
    {ready ? <AppIcon name="right" size={13} color={colors.brandBlue} /> : null}
  </Pressable>;
}

const ratingStars = (rating: number) => `${'★'.repeat(Math.round(rating))}${'☆'.repeat(5 - Math.round(rating))}`;
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl }, summary: { alignItems: 'center', padding: spacing.xl, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.surface }, summaryValue: { color: colors.ink, fontSize: 24, fontWeight: '900' }, stars: { color: '#E2B600', fontSize: 21, marginTop: 5 }, summaryText: { color: colors.muted, fontSize: 8, marginTop: 6 }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.xxl, marginBottom: spacing.sm }, card: { minHeight: 74, flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, photo: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#F4F8FA' }, photoImage: { width: 48, height: 48 }, copy: { flex: 1, marginLeft: spacing.md }, name: { color: colors.text, fontSize: 10, fontWeight: '700' }, meta: { color: colors.muted, fontSize: 8, marginTop: 4 }, pending: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: 96 }, pendingText: { color: colors.brandBlue, fontSize: 8, fontWeight: '800', textAlign: 'right' }, doneText: { color: colors.success }, empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700' }, emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 4 } });
