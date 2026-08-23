import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyGivenReviews, useMyTransactions } from '@/hooks/api';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';

export default function ReviewsScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const transactionState = useMyTransactions();
  const transactions = transactionState.items;
  const reviewedIds = useMyGivenReviews();
  const eligible = transactions
    .filter((transaction) => (transaction.buyerId === player.id && transaction.sellerType === 'player') || (transaction.sellerId === player.id && transaction.buyerType === 'player'))
    .map((t) => ({ id: t.id, price: t.price, vehicleId: t.vehicleGameId, buyer: { id: t.buyerId, displayName: t.buyerName }, seller: { id: t.sellerId, displayName: t.sellerName } }));
  const vehicles = useVehiclesByIdsBatch(eligible.map((transaction) => transaction.vehicleId));

  return <View style={styles.screen}><MarketHeader title="İşlem Değerlendirmeleri" compact onBack={() => router.back()} /><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.summary}><Text style={styles.summaryValue}>{player.reputation.rating.toFixed(1)} / 5</Text><Text style={styles.stars}>{ratingStars(player.reputation.rating)}</Text><Text style={styles.summaryText}>{player.reputation.reviewCount} değerlendirme · Seviye puanından bağımsız itibar</Text></View>
    <Text style={styles.sectionTitle}>Tamamlanan İşlemler</Text>
    {eligible.map((transaction) => { const vehicle = vehicles.find((item) => item.id === transaction.vehicleId); const other = transaction.buyer.id === player.id ? transaction.seller : transaction.buyer; const reviewed = reviewedIds.includes(transaction.id); if (!vehicle) return null; return <Pressable accessibilityLabel={`${other.displayName} işlemini değerlendir`} key={transaction.id} onPress={() => router.push(`/review/${transaction.id}`)} style={styles.card}><View style={styles.icon}><AppIcon name="car" size={20} color={colors.brandBlue} /></View><View style={styles.copy}><Text style={styles.name}>{vehicle.brand} {vehicle.model} · {other.displayName}</Text><Text style={styles.meta}>{formatPrice(transaction.price)}</Text></View>{reviewed ? <View style={styles.done}><Text style={styles.doneStars}>★</Text><Text style={styles.doneText}>Gönderildi</Text></View> : <View style={styles.pending}><Text style={styles.pendingText}>PUANLA</Text><AppIcon name="right" size={13} color={colors.brandBlue} /></View>}</Pressable>; })}
    {eligible.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>Değerlendirilecek işlem yok</Text><Text style={styles.emptyText}>Bir oyuncuyla alım veya satış tamamlandığında işlem burada görünür.</Text></View>}
    {transactionState.canLoadMore ? <Pressable accessibilityLabel="Daha fazla işlem yükle" onPress={transactionState.loadMore} style={styles.empty}><Text style={styles.emptyTitle}>Daha Fazla Yükle</Text></Pressable> : null}
  </ScrollView></View>;
}

const ratingStars = (rating: number) => `${'★'.repeat(Math.round(rating))}${'☆'.repeat(5 - Math.round(rating))}`;
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl }, summary: { alignItems: 'center', padding: spacing.xl, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.surface }, summaryValue: { color: colors.ink, fontSize: 24, fontWeight: '900' }, stars: { color: '#E2B600', fontSize: 21, marginTop: 5 }, summaryText: { color: colors.muted, fontSize: 8, marginTop: 6 }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.xxl, marginBottom: spacing.sm }, card: { minHeight: 70, flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, copy: { flex: 1, marginLeft: spacing.md }, name: { color: colors.text, fontSize: 10, fontWeight: '700' }, meta: { color: colors.muted, fontSize: 8, marginTop: 4 }, pending: { flexDirection: 'row', alignItems: 'center', gap: 3 }, pendingText: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' }, done: { alignItems: 'flex-end' }, doneStars: { color: '#E2B600', fontSize: 10 }, doneText: { color: colors.success, fontSize: 7, marginTop: 3 }, empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700' }, emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 4 } });
