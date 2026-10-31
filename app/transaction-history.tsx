import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyTransactions } from '@/hooks/api';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { tradeCashFlow } from '@/lib/tradeHistory';

type Filter = 'all' | 'bought' | 'sold' | 'trade' | 'scrap' | 'system';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tümü' }, { id: 'bought', label: 'Aldıklarım' },
  { id: 'sold', label: 'Sattıklarım' }, { id: 'trade', label: 'Takaslar' },
  { id: 'scrap', label: 'Hurdalık' }, { id: 'system', label: 'Sistem' },
];

export default function TransactionHistoryScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const state = useMyTransactions();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(() => state.items.filter((row) => {
    // Takasın iki muhasebe kaydı vardır; oyuncunun aldığı aracı temel alıp tek kart göster.
    if (row.source === 'trade' && row.buyerId !== player.id) return false;
    if (filter === 'all') return true;
    if (filter === 'trade') return row.source === 'trade';
    if (filter === 'bought') return row.buyerId === player.id && row.source !== 'admin_grant';
    if (filter === 'sold') return row.sellerId === player.id && row.source !== 'scrap';
    if (filter === 'scrap') return row.source === 'scrap';
    return row.source === 'admin_grant';
  }), [state.items, player.id, filter]);
  const acquiredVehicles = useVehiclesByIdsBatch(rows.map((row) => row.vehicleGameId));
  const exchangedVehicles = useVehiclesByIdsBatch(rows.filter((row) => row.source === 'trade').map((row) => row.exchangedVehicleGameId).filter((id): id is string => Boolean(id)));
  const pairedTradeRows = useMemo(() => new Map(state.items.filter((row) => row.source === 'trade' && row.tradeGroupId).map((row) => [`${row.tradeGroupId}:${row.vehicleGameId}`, row])), [state.items]);

  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="İşlem Geçmişi" compact onBack={() => router.back()} />
    <ScrollView horizontal style={styles.filterScroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {FILTERS.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: filter === item.id }} onPress={() => setFilter(item.id)} style={[styles.filter, filter === item.id && styles.filterActive]}><Text style={[styles.filterText, filter === item.id && styles.filterTextActive]}>{item.label}</Text></Pressable>)}
    </ScrollView>
    <FlatList
      data={rows}
      keyExtractor={(row) => row.id}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={5}
      contentContainerStyle={styles.content}
      renderItem={({ item: row }) => {
        const acquiredVehicle = acquiredVehicles.find((item) => item.id === row.vehicleGameId);
        const acquiredTitle = row.vehicleTitle ?? (acquiredVehicle ? `${acquiredVehicle.brand} ${acquiredVehicle.model} ${acquiredVehicle.trim}` : 'Araç');
        const acquiredPhotos = row.vehiclePhotoUrl ? [row.vehiclePhotoUrl] : acquiredVehicle?.photoUrls ?? [];
        if (row.source === 'trade') {
          const pair = row.tradeGroupId && row.exchangedVehicleGameId ? pairedTradeRows.get(`${row.tradeGroupId}:${row.exchangedVehicleGameId}`) : undefined;
          const exchangedVehicle = exchangedVehicles.find((item) => item.id === row.exchangedVehicleGameId);
          const exchangedTitle = row.exchangedVehicleTitle ?? pair?.vehicleTitle ?? (exchangedVehicle ? `${exchangedVehicle.brand} ${exchangedVehicle.model} ${exchangedVehicle.trim}` : 'Verdiğin araç');
          const exchangedPhotos = row.exchangedVehiclePhotoUrl ? [row.exchangedVehiclePhotoUrl] : pair?.vehiclePhotoUrl ? [pair.vehiclePhotoUrl] : exchangedVehicle?.photoUrls ?? [];
          const cashFlow = tradeCashFlow(row, player.id);
          return <View key={row.id} style={styles.tradeCard}>
            <View style={styles.tradeHeader}><Text style={styles.tradeHeading}>TAKAS TAMAMLANDI</Text><Text style={styles.tradeDate}>{new Date(row.completedAt).toLocaleDateString('tr-TR')}</Text></View>
            <View style={styles.tradeVehicles}>
              <View style={styles.tradeVehicle}>
                <VehiclePhoto photoUrls={exchangedPhotos} label="Fotoğraf yok" style={styles.tradePhoto} />
                <View style={styles.tradeVehicleCopy}><Text style={styles.tradeEyebrow}>VERDİĞİN ARAÇ</Text><Text style={styles.tradeVehicleTitle} numberOfLines={2}>{exchangedTitle}</Text></View>
              </View>
              <View style={styles.tradeFlow}>
                <AppIcon name="down" size={17} color={colors.brandBlue} />
                {cashFlow !== 'none' ? <Text style={[styles.tradeCash, cashFlow === 'received' && styles.tradeCashReceived]}>
                  {cashFlow === 'received' ? '+' : '−'}{formatPrice(row.tradeCashAmount!)} {cashFlow === 'received' ? 'aldın' : 'ödedin'}
                </Text> : <Text style={styles.tradeNoCash}>Nakit farksız</Text>}
              </View>
              <View style={styles.tradeVehicle}>
                <VehiclePhoto photoUrls={acquiredPhotos} label="Fotoğraf yok" style={styles.tradePhoto} />
                <View style={styles.tradeVehicleCopy}><Text style={styles.tradeEyebrow}>ALDIĞIN ARAÇ</Text><Text style={styles.tradeVehicleTitle} numberOfLines={2}>{acquiredTitle}</Text></View>
              </View>
            </View>
            <View style={styles.tradeFooter}><Text style={styles.tradeCounterpart} numberOfLines={1}>Takas yaptığın: {row.sellerName}</Text></View>
          </View>;
        }
        const bought = row.buyerId === player.id;
        const label = row.source === 'quick_sale' ? 'HIZLI SATILDI' : row.source === 'scrap'
          ? row.scrapDisposition === 'parts' ? 'PARÇALIK OLARAK HURDALIĞA SATILDI' : 'HURDALIĞA SATILDI'
          : row.source === 'admin_grant' ? 'SİSTEMDEN GELDİ' : bought ? 'SATIN ALINDI' : 'SATILDI';
        return <View key={row.id} style={styles.card}>
          <VehiclePhoto photoUrls={acquiredPhotos} label="Fotoğraf yok" style={styles.photo} />
          <View style={styles.copy}><Text style={styles.title} numberOfLines={2}>{acquiredTitle}</Text><Text style={styles.meta} numberOfLines={2}>{bought ? row.sellerName : row.buyerName} · {new Date(row.completedAt).toLocaleString('tr-TR')}</Text><Text style={[styles.status, row.scrapDisposition === 'parts' && styles.partsStatus]}>{label}</Text><Text style={styles.price}>{row.price === 0 ? 'Hediye' : formatPrice(row.price)}</Text>{!bought && row.sellerAccounting ? <View><Text style={styles.meta}>Alış: {formatPrice(row.sellerAccounting.acquisition)}</Text><Text style={styles.meta}>Satış kesintileri: {formatPrice(row.sellerAccounting.saleFees)}</Text><Text style={styles.meta}>Hesaba geçen: {formatPrice(row.sellerAccounting.proceeds)}</Text><Text style={[styles.meta, { color: row.sellerAccounting.margin >= 0 ? colors.brandBlue : colors.danger }]}>Alış-satış farkı: {formatPrice(row.sellerAccounting.margin)}</Text><Text style={styles.meta}>Tamir, ekspertiz ve tanıtım giderleri bu farka dahil değildir.</Text></View> : !bought ? <Text style={styles.meta}>Bu işlem için ayrıntılı maliyet kaydı bulunmuyor.</Text> : null}</View>
        </View>;
      }}
      ListEmptyComponent={ <View style={styles.empty}><View style={styles.emptyIcon}><AppIcon name="document" size={28} color={colors.brandBlue} /></View><Text style={styles.emptyTitle}>Henüz işlem bulunmuyor</Text><Text style={styles.emptyText}>{filter === 'all' ? 'Tamamladığın alım, satış ve hurdalık işlemleri burada görünecek.' : 'Bu filtreye ait tamamlanmış bir işlem yok.'}</Text></View>}
      ListFooterComponent={state.canLoadMore ? <Pressable onPress={state.loadMore} style={styles.more}><Text style={styles.moreText}>DAHA FAZLA YÜKLE</Text></Pressable> : null}
    />
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  filterScroller: { flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  filters: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  filter: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  filterActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  filterText: { color: colors.text, fontSize: 9, fontWeight: '800' },
  filterTextActive: { color: colors.surface },
  content: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxxl },
  card: { flexDirection: 'row', alignItems: 'center', minHeight: 100, padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  photo: { width: 68, height: 68 },
  copy: { flex: 1, minWidth: 0, marginHorizontal: spacing.md },
  title: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  status: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', marginTop: 6 },
  partsStatus: { color: colors.danger },
  price: { color: colors.ink, fontSize: 10, fontWeight: '900', marginTop: spacing.xs },
  tradeCard: { padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface },
  tradeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  tradeHeading: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  tradeDate: { color: colors.muted, fontSize: 9 },
  tradeVehicles: { gap: spacing.xs },
  tradeVehicle: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xs, borderRadius: 8, backgroundColor: '#F5F8FA' },
  tradeVehicleCopy: { flex: 1, minWidth: 0, paddingRight: spacing.xs },
  tradeEyebrow: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  tradePhoto: { width: 100, height: 72, borderRadius: 5 },
  tradeVehicleTitle: { color: colors.ink, fontSize: 11, fontWeight: '800', marginTop: spacing.xs },
  tradeFlow: { minHeight: 35, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  tradeFooter: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, marginTop: spacing.md },
  tradeCounterpart: { flex: 1, color: colors.muted, fontSize: 10 },
  tradeCash: { color: colors.danger, fontSize: 10, fontWeight: '900' },
  tradeCashReceived: { color: '#14854A' },
  tradeNoCash: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  empty: { alignItems: 'center', justifyContent: 'center', minHeight: 250, marginTop: spacing.sm, padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyIcon: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg, backgroundColor: '#EEF5F8' },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  emptyText: { maxWidth: 260, color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: spacing.sm },
  more: { alignItems: 'center', minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.ink },
  moreText: { color: colors.ink, fontWeight: '900', fontSize: 9 },
});
