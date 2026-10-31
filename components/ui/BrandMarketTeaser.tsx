import { useQuery } from 'convex/react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '@/convex/_generated/api';
import { useSafeRouter } from '@/lib/navigation';
import { BrandChart } from './BrandChart';
import { BrandIdentityMark } from './BrandIdentityMark';
import { LocalizedText as Text } from './LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { minuteMarketDisplayQuote } from '@/shared/brandMarketDisplay';

export function BrandMarketTeaser({ enabled = true }: { enabled?: boolean }) {
  const router = useSafeRouter();
  const data = useQuery(api.brandMarket.board, enabled ? { includeNews: false } : 'skip');
  const now = useMinuteNow();
  const favorites = (data?.markets ?? []).filter(row => row.favorite);
  const serverLeaders = favorites.length ? favorites.slice(0, 4) : [...(data?.markets ?? [])].sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent)).slice(0, 2);
  const leaders = serverLeaders.map(row => {
    const quote = minuteMarketDisplayQuote({ brand: row.brand, price: row.price,
      previousClose: row.previousClose, updatedAt: row.updatedAt, now });
    return { ...row, price: quote.price, changePercent: quote.changePercent,
      history: quote.price === row.price ? row.history : [...row.history.slice(-23), quote.price] };
  });
  return <Pressable accessibilityLabel="Marka Piyasası'nı aç" onPress={() => router.push('/market' as never)} style={styles.card}>
    <View style={styles.row}><View><Text style={styles.eyebrow}>MARKA PİYASASI</Text><Text style={styles.title}>{favorites.length ? 'Favori markaların' : 'Markaların nabzı'}</Text><Text style={styles.subtitle}>{favorites.length ? `${favorites.length} marka takipte · tüm fiyatlar üstte akıyor` : 'Araç satışlarını izle, sanal pay alıp sat.'}</Text></View><Text style={styles.arrow}>↗</Text></View>
    {leaders.length ? <View style={styles.markets}>{leaders.map(row => <View key={row.brand} style={styles.market}><BrandIdentityMark brand={row.brand} size={29} /><View style={{ flex: 1, marginLeft: 8 }}><Text style={styles.brand}>{row.brand}</Text><Text style={styles.price}>{new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(row.price)} ₺</Text></View><View style={styles.chart}><BrandChart values={row.history} rising={row.changePercent >= 0} height={38} /></View><Text style={[styles.move, { color: row.changePercent >= 0 ? '#67E0B0' : '#FF8F9C' }]}>{row.changePercent >= 0 ? '+' : ''}{row.changePercent.toFixed(2).replace('.', ',')}%</Text></View>)}</View> : <Text style={styles.pending}>Endeksleri görmek için dokun</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, marginTop: spacing.xl, backgroundColor: '#0D1A25', borderRadius: 14, padding: 19 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, eyebrow: { color: colors.primary, fontWeight: '900', fontSize: 10, letterSpacing: 1.2 }, title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 6 }, subtitle: { color: '#99ADBA', fontSize: 12, marginTop: 3 }, arrow: { color: colors.primary, fontSize: 25, fontWeight: '900' },
  markets: { marginTop: 15, borderTopWidth: 1, borderTopColor: '#344450' }, market: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#273843', paddingVertical: 10 }, brand: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 }, price: { color: '#9FB3C0', fontSize: 11, marginTop: 2 }, chart: { width: 72, marginRight: 8 }, move: { fontSize: 12, fontWeight: '900', width: 65, textAlign: 'right' }, pending: { color: '#99ADBA', marginTop: 15, fontSize: 12 },
});
