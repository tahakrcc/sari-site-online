import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useIsFocused } from '@/hooks/useIsFocused';

// react-native-web'de Animated.loop + useNativeDriver:true tek tur sonra durur;
// web'de JS driver kullan, native'de performans için native driver'da kal.
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

import { colors, spacing } from '@/constants/theme';
export type TickerItem = { id: string; label: string; price: number; changePercent: number; path: string };
const quote = (price: number) => `${price.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
const TICKER_SPEED = 45;

// Sürekli yumuşak kayan (marquee) canlı piyasa şeridi.
export function LiveTicker({ items, onPressLabel, onPressItem }: { items: TickerItem[]; onPressLabel: () => void; onPressItem: (item: TickerItem) => void }) {
  const tx = useRef(new Animated.Value(0)).current;
  const isFocused = useIsFocused();
  const [cycleWidth, setCycleWidth] = useState(0);

  useEffect(() => {
    tx.setValue(0);
    if (!isFocused || items.length < 2 || cycleWidth <= 0) return;
    const single = cycleWidth;
    const duration = (single / TICKER_SPEED) * 1000;
    tx.setValue(0);
    const anim = Animated.loop(Animated.timing(tx, { toValue: -single, duration, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER, isInteraction: false }));
    anim.start();
    return () => anim.stop();
  }, [isFocused, items.length, cycleWidth, tx]);

  if (!items.length) return null;


  return (
    <View style={styles.ticker}>
      <Pressable accessibilityLabel="Marka piyasasını aç" onPress={onPressLabel} style={styles.label}>
        <View style={styles.dot} /><Text style={styles.labelText}>BORSA</Text>
      </Pressable>
      <View style={styles.track}>
        <Animated.View style={[styles.row, { transform: [{ translateX: tx }] }]}>
          {[0, 1].map(copy => <View key={copy} style={styles.row}
            accessibilityElementsHidden={copy === 1} importantForAccessibility={copy === 1 ? 'no-hide-descendants' : 'auto'}
            onLayout={copy === 0 ? event => { const width = event.nativeEvent.layout.width; if (width > 0) setCycleWidth(width); } : undefined}>
          {items.map((item, index) => (
            <Pressable accessibilityLabel={`${item.label} endeksini aç`} key={`${item.id}-${index}`} onPress={() => onPressItem(item)} style={styles.item}>
              <Text style={styles.text} numberOfLines={1}>{item.label}</Text>
              <Text style={styles.price}>{quote(item.price)}</Text>
              <Text style={[styles.move, { color: item.changePercent >= 0 ? colors.success : colors.danger }]}>{item.changePercent >= 0 ? '↗' : '↘'} {Math.abs(item.changePercent).toFixed(2).replace('.', ',')}%</Text>
              <Text style={styles.bullet}>•</Text>
            </Pressable>
          ))}
          </View>)}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticker: { minHeight: 30, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#D9BD45', backgroundColor: '#FFF9E2', overflow: 'hidden' },
  label: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, backgroundColor: colors.primary, zIndex: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, marginRight: 4, backgroundColor: colors.danger },
  labelText: { color: colors.ink, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 },
  track: { flex: 1, justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', flexShrink: 0, alignItems: 'center' },
  item: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', minHeight: 30, paddingVertical: 6, paddingLeft: spacing.sm },
  text: { color: colors.text, fontSize: 7, fontWeight: '700' },
  price: { color: colors.brandBlue, fontSize: 7, fontWeight: '900', marginLeft: 5 },
  move: { fontSize: 7, fontWeight: '900', marginLeft: 5 },
  bullet: { color: colors.primaryDark, fontSize: 8, paddingHorizontal: 7 },
});
