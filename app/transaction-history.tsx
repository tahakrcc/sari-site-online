import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyTransactions } from '@/hooks/api';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';

type Filter = 'all' | 'bought' | 'sold' | 'trade' | 'scrap' | 'system';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'Tümü' }, { id: 'bought', label: 'Aldıklarım' }, { id: 'sold', label: 'Sattıklarım' }, { id: 'trade', label: 'Takaslar' }, { id: 'scrap', label: 'Hurdalık' }, { id: 'system', label: 'Sistem' }];

export default function TransactionHistoryScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const state = useMyTransactions();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = state.items.filter((row) => filter === 'all' || (filter === 'bought' && row.buyerId === player.id && row.source !== 'admin_grant') || (filter === 'sold' && row.sellerId === player.id && row.source !== 'scrap') || (filter === 'trade' && row.source === 'trade') || (filter === 'scrap' && row.source === 'scrap') || (filter === 'system' && row.source === 'admin_grant'));
  const vehicles = useVehiclesByIdsBatch(rows.map((row) => row.vehicleGameId));
  return <View style={styles.screen}><MarketHeader title="Eski İşlemler" compact onBack={() => router.back()} /><ScrollView horizontal style={styles.filterScroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{FILTERS.map((item) => <Pressable key={item.id} onPress={() => setFilter(item.id)} style={[styles.filter, filter === item.id && styles.filterActive]}><Text style={[styles.filterText, filter === item.id && styles.filterTextActive]}>{item.label}</Text></Pressable>)}</ScrollView><ScrollView contentContainerStyle={styles.content}>
    {rows.map((row) => {
      const vehicle = vehicles.find((item) => item.id === row.vehicleGameId);
      const bought = row.buyerId === player.id;
      const label = row.source === 'scrap'
        ? row.scrapDisposition === 'parts' ? 'PARÇALIK OLARAK HURDALIĞA SATILDI' : 'HURDALIĞA SATILDI'
        : row.source === 'trade' ? 'TAKASLA ALINDI'
        : row.source === 'admin_grant' ? 'SİSTEMDEN GELDİ' : bought ? 'SATIN ALINDI' : 'SATILDI';
      const counterpart = bought ? row.sellerName : row.buyerName;
      const photoUrls = vehicle?.photoUrls?.length ? vehicle.photoUrls : row.vehiclePhotoUrl ? [row.vehiclePhotoUrl] : [];
      return <View key={row.id} style={styles.card}><View style={styles.photo}>{photoUrls.length ? <VehiclePhoto photoUrls={photoUrls} label={row.vehicleTitle ?? row.vehicleGameId} style={styles.photoImage} /> : <AppIcon name="car" size={24} color={colors.brandBlue} />}</View><View style={styles.copy}><Text style={styles.title}>{row.vehicleTitle ?? (vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : row.vehicleGameId)}</Text><Text style={styles.meta}>{counterpart} · {new Date(row.completedAt).toLocaleString('tr-TR')}</Text>{row.source === 'trade' && row.exchangedVehicleGameId ? <Text style={styles.tradeMeta}>Karşı araç: {row.exchangedVehicleGameId}{row.tradeCashAmount ? ` · Nakit farkı ${formatPrice(row.tradeCashAmount)}` : ''}</Text> : null}<Text style={[styles.status, row.scrapDisposition === 'parts' && styles.partsStatus]}>{label}</Text></View><Text style={styles.price}>{row.source === 'trade' ? 'TAKAS' : row.price === 0 ? 'Hediye' : formatPrice(row.price)}</Text></View>;
    })}
    {rows.length === 0 ? <View style={styles.empty}><View style={styles.emptyIcon}><AppIcon name="document" size={28} color={colors.brandBlue} /></View><Text style={styles.emptyTitle}>Henüz işlem bulunmuyor</Text><Text style={styles.emptyText}>{filter === 'all' ? 'Tamamladığın alım, satış ve hurdalık işlemleri burada görünecek.' : 'Bu filtreye ait tamamlanmış bir işlem yok.'}</Text></View> : null}
    {state.canLoadMore ? <Pressable onPress={state.loadMore} style={styles.more}><Text style={styles.moreText}>DAHA FAZLA YÜKLE</Text></Pressable> : null}
  </ScrollView></View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, filterScroller: { flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, filters: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm }, filter: { height: 38, justifyContent: 'center', paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, filterActive: { backgroundColor: colors.ink, borderColor: colors.ink }, filterText: { color: colors.text, fontSize: 9, fontWeight: '800' }, filterTextActive: { color: colors.surface }, content: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxxl }, card: { flexDirection: 'row', alignItems: 'center', minHeight: 86, padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, photo: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#F4F8FA' }, photoImage: { width: 58, height: 58 }, copy: { flex: 1, marginHorizontal: spacing.md }, title: { color: colors.ink, fontSize: 11, fontWeight: '800' }, meta: { color: colors.muted, fontSize: 8, marginTop: 4 }, tradeMeta: { color: colors.primaryDark, fontSize: 8, fontWeight: '700', marginTop: 4 }, status: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', marginTop: 6 }, partsStatus: { color: colors.danger }, price: { color: colors.ink, fontSize: 10, fontWeight: '900' }, empty: { alignItems: 'center', justifyContent: 'center', minHeight: 250, marginTop: spacing.sm, padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyIcon: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg, backgroundColor: '#EEF5F8' }, emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, emptyText: { maxWidth: 260, color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: spacing.sm }, more: { alignItems: 'center', padding: spacing.lg, borderWidth: 1, borderColor: colors.ink }, moreText: { color: colors.ink, fontWeight: '900', fontSize: 9 } });
