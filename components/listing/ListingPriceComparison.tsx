import { StyleSheet, View } from 'react-native';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';

type Props = {
  marketValue: number | null | undefined;
  currentPrice: number;
  newPrice: number;
};

export function ListingPriceComparison({ marketValue, currentPrice, newPrice }: Props) {
  const validMarketValue = typeof marketValue === 'number' && Number.isFinite(marketValue) && marketValue > 0
    ? marketValue : null;
  const difference = validMarketValue !== null && newPrice > 0
    ? Math.round(Math.abs((newPrice - validMarketValue) / validMarketValue) * 100)
    : null;
  const comparison = difference === null || validMarketValue === null ? null
    : newPrice === validMarketValue ? 'Yeni fiyat piyasa değeriyle aynı.'
      : `Yeni fiyat piyasa değerinin ${difference === 0 ? '%1’den az' : `%${difference}`} ${newPrice > validMarketValue ? 'üzerinde' : 'altında'}.`;

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Fiyat karşılaştırması</Text>
      <View style={styles.row}>
        <Text style={styles.label}>Aracın piyasa değeri</Text>
        <Text selectable style={styles.value}>{marketValue === undefined ? 'Yükleniyor…'
          : validMarketValue !== null ? formatPrice(validMarketValue) : 'Mevcut değil'}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Mevcut ilan fiyatı</Text>
        <Text selectable style={styles.value}>{formatPrice(currentPrice)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Yeni fiyat</Text>
        <Text selectable style={styles.newValue}>{newPrice > 0 ? formatPrice(newPrice) : '—'}</Text>
      </View>
      {comparison ? <Text style={styles.comparison}>{comparison}</Text> : null}
      <Text style={styles.note}>Piyasa değeri karşılaştırma içindir; satış fiyatını sen belirlersin.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
  label: { flex: 1, color: colors.muted, fontSize: 11 },
  value: { flexShrink: 1, color: colors.ink, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  newValue: { flexShrink: 1, color: colors.brandBlue, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  comparison: { color: colors.brandBlue, fontSize: 11, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 10, lineHeight: 15 },
});
