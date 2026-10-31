import { useScreenActive } from '@/hooks/useScreenActive';
import { useAppFontScale } from '@/hooks/useAppFontScale';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery } from 'convex/react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { api } from '@/convex/_generated/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BrandChart } from '@/components/ui/BrandChart';
import { MarketPulse } from '@/components/ui/MarketPulse';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandIdentityMark } from '@/components/ui/BrandIdentityMark';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useSafeRouter } from '@/lib/navigation';
import { colors, spacing } from '@/constants/theme';
import { BrandMarketGate } from '@/components/progression/BrandMarketGate';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { minuteMarketDisplayQuote } from '@/shared/brandMarketDisplay';

const money = (n: number) => `${new Intl.NumberFormat('tr-TR').format(Math.round(n))} ₺`;
const indexPrice = (n: number) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} ₺`;
const percent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')}%`;
const viewPreferenceKey = 'brand-market-view-v1';

export default function BrandMarketScreen() {
  return <BrandMarketGate><BrandMarketContent /></BrandMarketGate>;
}

function BrandMarketContent() {
  const router = useSafeRouter();
  const active = useScreenActive();
  const { width } = useWindowDimensions();
  const fontScale = useAppFontScale();
  const singleColumn = width < 380 || fontScale >= 1.3;
  const data = useQuery(api.brandMarket.board, active ? { includeNews: false } : 'skip');
  const setWatch = useMutation(api.brandMarket.setWatch);
  const [search, setSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const minuteNow = useMinuteNow(active);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(viewPreferenceKey).then(saved => {
      if (active && saved === 'grid') setViewMode('grid');
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const toggleView = () => {
    const next = viewMode === 'list' ? 'grid' : 'list';
    setViewMode(next);
    void AsyncStorage.setItem(viewPreferenceKey, next).catch(() => undefined);
  };
  const serverMarkets = useMemo(() => [...(data?.markets ?? [])]
    .sort((a, b) => a.brand.localeCompare(b.brand, 'tr')), [data?.markets]);
  const markets = useMemo(() => serverMarkets.map(row => {
    const quote = minuteMarketDisplayQuote({ brand: row.brand, price: row.price,
      previousClose: row.previousClose, updatedAt: row.updatedAt, now: minuteNow });
    return { ...row, price: quote.price, changePercent: quote.changePercent,
      history: quote.price === row.price ? row.history : [...row.history.slice(-23), quote.price] };
  }), [serverMarkets, minuteNow]);
  const visibleMarkets = useMemo(() => markets.filter(row =>
    (!favoritesOnly || row.favorite) && row.brand.toLocaleLowerCase('tr-TR').includes(search.trim().toLocaleLowerCase('tr-TR')),
  ), [markets, favoritesOnly, search]);
  const changeFavorite = (brand: string, favorite: boolean, alertsEnabled: boolean, targetPrice?: number | null) => {
    void setWatch({ brand, favorite, alertsEnabled, targetPrice: targetPrice ?? undefined }).catch(() => undefined);
  };
  const changeAlert = (brand: string, favorite: boolean, alertsEnabled: boolean) => {
    if (!alertsEnabled) {
      router.push({ pathname: '/market/[brand]', params: { brand, openAlert: '1' } } as never);
      return;
    }
    void setWatch({ brand, favorite, alertsEnabled: false }).catch(() => undefined);
  };
  const portfolio = serverMarkets.reduce((sum, row) => sum + row.quantity * row.price, 0);
  const cost = serverMarkets.reduce((sum, row) => sum + row.costBasis, 0);
  const averageMove = markets.length ? markets.reduce((sum, row) => sum + row.changePercent, 0) / markets.length : 0;
  return <ScreenSafeArea keyboardAvoiding style={styles.screen}>
    <MarketHeader title="Marka Piyasası" compact onBack={() => router.back()} />
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>SARI ARABA · SANAL PİYASA</Text>
        <Text style={styles.heroTitle}>Piyasayı takip et.</Text>
        <Text style={styles.heroDesc}>Markaları izle, oyun parasıyla işlem yap.</Text>
        <View style={styles.heroStats}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Portföyümü aç, güncel değeri ${money(portfolio)}`} onPress={() => router.push('/market/portfolio' as never)} style={[styles.statColumn, styles.portfolioButton]}><Text style={styles.statLabel}>PORTFÖYÜM</Text><Text style={styles.statValue}>{money(portfolio)}</Text><Text style={styles.portfolioLink}>Detay ›</Text></Pressable>
          <View style={styles.statColumn}><Text style={styles.statLabel}>NAKİT BAKİYEM</Text><Text style={styles.statValue}>{money(data?.availableBalance ?? 0)}</Text></View>
          <View style={styles.statRight}><Text style={styles.statLabel}>GÜNLÜK PİYASA</Text><Text style={[styles.statValue, { color: averageMove >= 0 ? '#67E0B0' : '#FF8F9C' }]}>{percent(averageMove)}</Text></View>
        </View>
        {cost > 0 && <Text style={styles.portfolioHint}>Alış maliyeti {money(cost)} · Tahmini fark {money(portfolio - cost)}</Text>}
      </View>
      <View style={styles.searchBox}><AppIcon name="search" size={20} color={colors.muted} /><TextInput accessibilityLabel="Marka endeksi ara" placeholder="Marka ara" placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch} autoCorrect={false} style={styles.searchInput} /></View>
      <View style={styles.filters}><Pressable accessibilityLabel="Tüm markaları göster" onPress={() => setFavoritesOnly(false)} style={[styles.filter, !favoritesOnly && styles.filterActive]}><Text style={[styles.filterText, !favoritesOnly && styles.filterActiveText]}>Tümü</Text></Pressable><Pressable accessibilityLabel="Favori markaları göster" onPress={() => setFavoritesOnly(true)} style={[styles.filter, favoritesOnly && styles.filterActive]}><Text style={[styles.filterText, favoritesOnly && styles.filterActiveText]}>★ Favoriler ({markets.filter(row => row.favorite).length})</Text></Pressable></View>
      <View style={styles.sectionHead}><Text style={styles.heading}>Marka endeksleri</Text><Pressable accessibilityRole="button" accessibilityLabel={viewMode === 'list' ? 'İki sütunlu kart görünümüne geç' : 'Liste görünümüne geç'} accessibilityHint="Marka kartlarının yerleşimini değiştirir" onPress={toggleView} style={styles.viewToggle}><AppIcon name={viewMode === 'list' ? 'grid' : 'list'} size={20} color={colors.brandBlue} /><Text style={styles.viewToggleText}>{viewMode === 'list' ? 'Kartlar' : 'Liste'}</Text></Pressable></View>
      {visibleMarkets.length ? <View style={viewMode === 'grid' ? styles.grid : undefined}>{visibleMarkets.map(row => {
        const rising = row.changePercent >= 0;
        if (viewMode === 'grid') return <View key={row.brand} style={[styles.gridCard, singleColumn && { width: '100%' }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${row.brand} endeksini incele, ${indexPrice(row.price)}, ${percent(row.changePercent)}`} onPress={() => router.push({ pathname: '/market/[brand]', params: { brand: row.brand } } as never)} style={styles.gridMain}>
            <View style={styles.gridTop}><BrandIdentityMark brand={row.brand} size={31} /><Text style={styles.gridBrand}>{row.brand}</Text></View>
            <Text style={styles.gridPrice}>{indexPrice(row.price)}</Text>
            <Text style={[styles.gridChange, { color: rising ? colors.success : colors.danger }]}>{rising ? '↗' : '↘'} {percent(row.changePercent)}</Text>
            <BrandChart values={row.history} rising={rising} height={37} />
          </Pressable>
          <View style={styles.gridActions}><Pressable accessibilityRole="button" accessibilityLabel={`${row.brand} ${row.favorite ? 'favorilerden çıkar' : 'favorilere ekle'}`} onPress={() => changeFavorite(row.brand, !row.favorite, row.alertsEnabled, row.alertTargetPrice)} style={styles.gridAction}><AppIcon name={row.favorite ? 'star' : 'heart'} size={19} color={row.favorite ? colors.primaryDark : colors.muted} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`${row.brand} ${row.alertsEnabled ? 'fiyat alarmını kapat' : 'fiyat alarmı kur'}`} onPress={() => changeAlert(row.brand, row.favorite, row.alertsEnabled)} style={styles.gridAction}><AppIcon name="bell" size={19} color={row.alertsEnabled ? colors.brandBlue : colors.muted} /></Pressable></View>
        </View>;
        return <View key={row.brand} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${row.brand} endeksini incele`} onPress={() => router.push({ pathname: '/market/[brand]', params: { brand: row.brand } } as never)} style={styles.cardMain}>
          <View pointerEvents="none">
          <View style={styles.cardTop}>
            <BrandIdentityMark brand={row.brand} size={38} />
            <View style={styles.brandInfo}><Text style={styles.brandName}>{row.brand}</Text><Text style={styles.cardSub}>{row.quantity ? `${row.quantity} pay sende` : 'Marka endeksi'}</Text></View>
            <MarketPulse value={row.price} rising={rising}><Text style={styles.price}>{indexPrice(row.price)}</Text></MarketPulse>
          </View>
          <View style={styles.cardBottom}><View style={styles.miniChart}><BrandChart values={row.history} rising={rising} height={52} /></View><View style={[styles.changePill, rising ? styles.upPill : styles.downPill]}><Text style={[styles.changeText, { color: rising ? colors.success : colors.danger }]}>{rising ? '↗' : '↘'} {percent(row.changePercent)}</Text></View></View>
          </View>
          </Pressable>
          <View style={styles.cardActions}><Pressable accessibilityLabel={`${row.brand} ${row.favorite ? 'favorilerden çıkar' : 'favorilere ekle'}`} onPress={() => changeFavorite(row.brand, !row.favorite, row.alertsEnabled, row.alertTargetPrice)} style={styles.action}><AppIcon name={row.favorite ? 'star' : 'heart'} size={17} color={row.favorite ? colors.primaryDark : colors.muted} /><Text style={styles.actionText}>{row.favorite ? 'Favoride' : 'Favorile'}</Text></Pressable><Pressable accessibilityLabel={`${row.brand} ${row.alertsEnabled ? 'fiyat alarmını kapat' : 'fiyat alarmı kur'}`} onPress={() => changeAlert(row.brand, row.favorite, row.alertsEnabled)} style={styles.action}><AppIcon name="bell" size={17} color={row.alertsEnabled ? colors.brandBlue : colors.muted} /><Text style={styles.actionText}>{row.alertsEnabled ? 'Alarm açık' : 'Fiyat alarmı'}</Text></Pressable></View>
        </View>;
      })}</View> : <View style={styles.empty}><Text style={styles.emptyTitle}>{markets.length ? 'Eşleşen marka yok' : 'Piyasa hazırlanıyor'}</Text><Text style={styles.emptyText}>{markets.length ? 'Aramayı veya favori filtresini değiştir.' : 'Katalog markaları yüklenince endeksler burada görünecek.'}</Text></View>}
      <Text style={styles.disclaimer}>Endeksler oyun içindeki gerçekleşen araç satışları, satış hızı ve aktif ilan arzına göre beş dakikada bir güncellenir. Kartlardaki küçük ara hareketler dakikalık gösterilir. Pay emirleri endeksi değiştirmez.</Text>
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 48 },
  hero: { backgroundColor: '#0D1A25', padding: 19, borderRadius: 16, overflow: 'hidden' },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  heroTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginTop: 9 },
  heroDesc: { color: '#A9B9C4', fontSize: 13, lineHeight: 19, marginTop: 7 },
  heroStats: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, borderTopColor: '#334351', paddingTop: 16, marginTop: 18 },
  statColumn: { flex: 1 }, statRight: { flex: 1, alignItems: 'flex-end' }, statLabel: { color: '#8EA6B4', fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  portfolioButton: { minHeight: 52 }, portfolioLink: { color: colors.primary, fontSize: 9, fontWeight: '900', marginTop: 4 },
  statValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 5 }, portfolioHint: { color: '#A9B9C4', marginTop: 12, fontSize: 11 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D9E0E4', borderRadius: 12, paddingHorizontal: 14, marginTop: 18, minHeight: 48 },
  searchInput: { flex: 1, color: colors.ink, fontSize: 15, minHeight: 46 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }, filter: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: '#CED8DD', backgroundColor: '#FFFFFF' }, filterActive: { backgroundColor: '#103747', borderColor: '#103747' }, filterText: { color: colors.muted, fontWeight: '800', fontSize: 12 }, filterActiveText: { color: '#FFFFFF' },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 11 },
  heading: { color: colors.ink, fontSize: 19, fontWeight: '900' }, viewToggle: { minHeight: 44, minWidth: 92, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: '#CBD9E0', backgroundColor: '#FFFFFF' }, viewToggleText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }, gridCard: { width: '48.5%', minHeight: 194, backgroundColor: '#FFFFFF', borderRadius: 13, borderWidth: 1, borderColor: '#E2E8EB', marginBottom: 10, overflow: 'hidden' }, gridMain: { flex: 1, padding: 12 }, gridTop: { flexDirection: 'row', alignItems: 'center', gap: 7 }, gridBrand: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' }, gridPrice: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 15 }, gridChange: { fontSize: 12, fontWeight: '900', marginTop: 4, marginBottom: 8 }, gridActions: { minHeight: 44, flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, borderTopColor: '#EEF1F3' }, gridAction: { paddingVertical: 8, width: '50%', minHeight: 43, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#E5E8EA' },
  cardMain: { padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandInfo: { flex: 1, minHeight: 42, justifyContent: 'center' }, brandName: { color: colors.ink, fontWeight: '900', fontSize: 16 },
  cardSub: { color: colors.muted, fontSize: 11, marginTop: 2 }, price: { color: colors.ink, fontWeight: '900', fontSize: 15 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 }, miniChart: { width: 125, height: 52 },
  changePill: { borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 }, upPill: { backgroundColor: '#E8F7F1' }, downPill: { backgroundColor: '#FFF0F1' },
  changeText: { fontWeight: '900', fontSize: 12 },
  cardActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EEF1F3', marginHorizontal: 14, marginBottom: 14, paddingTop: 6 }, action: { flex: 1, minHeight: 37, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, actionText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  news: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 10, overflow: 'hidden', marginBottom: 9, borderWidth: 1, borderColor: '#E5E8EA' },
  newsStripe: { width: 4 }, newsBrand: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  newsTitle: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 4 }, newsSummary: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  empty: { backgroundColor: '#FFFFFF', padding: 24, borderRadius: 12, alignItems: 'center' }, emptyTitle: { color: colors.ink, fontWeight: '800' }, emptyText: { color: colors.muted, fontSize: 12, marginTop: 6, textAlign: 'center' },
  quiet: { color: colors.muted, backgroundColor: '#FFFFFF', padding: 18, borderRadius: 10, lineHeight: 18 },
  disclaimer: { color: colors.subtle, fontSize: 10, lineHeight: 16, marginTop: 20 },
});
