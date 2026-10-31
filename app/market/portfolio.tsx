import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandChart } from '@/components/ui/BrandChart';
import { BrandIdentityMark } from '@/components/ui/BrandIdentityMark';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useSafeRouter } from '@/lib/navigation';
import { BrandMarketGate } from '@/components/progression/BrandMarketGate';

const money = (value: number) => `${new Intl.NumberFormat('tr-TR').format(Math.round(value))} ₺`;
const indexPrice = (value: number) => `${new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(value)} ₺`;
const signedMoney = (value: number) => `${value > 0 ? '+' : ''}${money(value)}`;
const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2).replace('.', ',')}%`;

export default function BrandPortfolioScreen() {
  return <BrandMarketGate><BrandPortfolioContent /></BrandMarketGate>;
}

function BrandPortfolioContent() {
  const router = useSafeRouter();
  const data = useQuery(api.brandMarket.board, { includeNews: false });
  const positions = useMemo(() => (data?.markets ?? [])
    .filter((row: { quantity: number }) => row.quantity > 0)
    .sort((a: { brand: string }, b: { brand: string }) => a.brand.localeCompare(b.brand, 'tr')),
  [data?.markets]);
  const totals = useMemo(() => positions.reduce((result: { value: number; cost: number }, row: { quantity: number; price: number; costBasis: number }) => ({
    value: result.value + row.quantity * row.price,
    cost: result.cost + row.costBasis,
  }), { value: 0, cost: 0 }), [positions]);
  const profit = totals.value - totals.cost;
  const profitPercent = totals.cost > 0 ? profit / totals.cost * 100 : 0;
  const profitable = profit >= 0;

  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Portföyüm" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>MARKA PAYLARIM</Text>
        <Text style={styles.heroValue}>{money(totals.value)}</Text>
        <Text style={styles.heroCaption}>Güncel portföy değeri</Text>
        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>ALIŞ MALİYETİ</Text><Text style={styles.summaryValue}>{money(totals.cost)}</Text></View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>TAHMİNİ KÂR / ZARAR</Text><Text style={[styles.summaryValue, { color: profitable ? '#67E0B0' : '#FF8F9C' }]}>{signedMoney(profit)}</Text><Text style={[styles.summaryPercent, { color: profitable ? '#67E0B0' : '#FF8F9C' }]}>{percent(profitPercent)}</Text></View>
        </View>
      </View>

      <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Elimdeki paylar</Text><Text style={styles.positionCount}>{positions.length} marka</Text></View>
      {!data ? <Text style={styles.loading}>Portföyün yükleniyor…</Text> : positions.length ? positions.map((row: { brand: string; quantity: number; price: number; costBasis: number; changePercent: number; history: number[] }) => {
        const value = row.quantity * row.price;
        const rowProfit = value - row.costBasis;
        const rowProfitPercent = row.costBasis > 0 ? rowProfit / row.costBasis * 100 : 0;
        const rowProfitable = rowProfit >= 0;
        return <Pressable key={row.brand} accessibilityRole="button" accessibilityLabel={`${row.brand} portföy detayı, ${row.quantity} pay, ${signedMoney(rowProfit)} tahmini fark`} onPress={() => router.push({ pathname: '/market/[brand]', params: { brand: row.brand } } as never)} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
          <View style={styles.cardHeader}>
            <BrandIdentityMark brand={row.brand} size={42} />
            <View style={styles.brandInfo}><Text style={styles.brandName}>{row.brand}</Text><Text style={styles.quantity}>{row.quantity} pay</Text></View>
            <View style={styles.valueInfo}><Text style={styles.valueLabel}>GÜNCEL DEĞER</Text><Text style={styles.currentValue}>{money(value)}</Text></View>
            <AppIcon name="right" size={18} color={colors.subtle} />
          </View>
          <View style={styles.quoteRow}>
            <View><Text style={styles.quoteLabel}>ORT. ALIŞ</Text><Text style={styles.quoteValue}>{indexPrice(row.costBasis / row.quantity)}</Text></View>
            <View style={styles.quoteRight}><Text style={styles.quoteLabel}>GÜNCEL FİYAT</Text><Text style={styles.quoteValue}>{indexPrice(row.price)}</Text></View>
          </View>
          <View style={styles.cardBottom}>
            <View style={styles.chart}><BrandChart values={row.history} rising={row.changePercent >= 0} height={45} /></View>
            <View style={[styles.profitPill, { backgroundColor: rowProfitable ? '#E8F7F1' : '#FFF0F1' }]}><Text style={[styles.profitValue, { color: rowProfitable ? colors.success : colors.danger }]}>{signedMoney(rowProfit)}</Text><Text style={[styles.profitPercent, { color: rowProfitable ? colors.success : colors.danger }]}>{percent(rowProfitPercent)}</Text></View>
          </View>
        </Pressable>;
      }) : <View style={styles.empty}>
        <View style={styles.emptyIcon}><AppIcon name="chartUp" size={27} color={colors.brandBlue} /></View>
        <Text style={styles.emptyTitle}>Portföyünde henüz marka payı yok</Text>
        <Text style={styles.emptyText}>Bir markanın payını aldığında alış maliyetini ve tahmini kazancını burada görebilirsin.</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.exploreButton}><Text style={styles.exploreText}>Piyasayı İncele</Text></Pressable>
      </View>}
      <Text style={styles.note}>Kâr/zarar, ortalama alış maliyeti ile güncel endeks değeri arasındaki tahmini farktır. Satış işlemindeki kesintiler ayrıca hesaplanır.</Text>
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 42 },
  hero: { backgroundColor: '#0D1A25', borderRadius: 16, padding: 19 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1.7 },
  heroValue: { color: '#FFFFFF', fontSize: 31, fontWeight: '900', marginTop: 10 },
  heroCaption: { color: '#A9B9C4', fontSize: 11, marginTop: 3 },
  summaryRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#334351', marginTop: 17, paddingTop: 15 },
  summaryItem: { flex: 1 }, summaryDivider: { width: 1, backgroundColor: '#334351', marginHorizontal: 15 },
  summaryLabel: { color: '#8EA6B4', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  summaryValue: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', marginTop: 5 },
  summaryPercent: { fontSize: 11, fontWeight: '900', marginTop: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 11 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '900' }, positionCount: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  loading: { color: colors.muted, backgroundColor: '#FFFFFF', borderRadius: 12, padding: 20 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8EB', borderRadius: 13, padding: 14, marginBottom: 10 },
  cardPressed: { opacity: 0.78 }, cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandInfo: { flex: 1 }, brandName: { color: colors.ink, fontSize: 16, fontWeight: '900' }, quantity: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 3 },
  valueInfo: { alignItems: 'flex-end' }, valueLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 }, currentValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 4 },
  quoteRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#EEF1F3', marginTop: 13, paddingTop: 12 },
  quoteRight: { alignItems: 'flex-end' }, quoteLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 }, quoteValue: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 4 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 }, chart: { width: 148, height: 45 },
  profitPill: { minWidth: 90, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7, alignItems: 'flex-end' }, profitValue: { fontSize: 13, fontWeight: '900' }, profitPercent: { fontSize: 10, fontWeight: '900', marginTop: 2 },
  empty: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8EB', borderRadius: 13, padding: 24, alignItems: 'center' },
  emptyIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#E7F3F8', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', textAlign: 'center', marginTop: 13 }, emptyText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  exploreButton: { minHeight: 46, alignSelf: 'stretch', backgroundColor: colors.brandBlue, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 18 }, exploreText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  note: { color: colors.subtle, fontSize: 10, lineHeight: 16, marginTop: 13 },
});
