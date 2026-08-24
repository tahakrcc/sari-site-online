import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

// react-native-web'de Animated.loop + useNativeDriver:true tek tur sonra durur;
// web'de JS driver kullan, native'de performans için native driver'da kal.
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';

export type TickerItem = { id: string; label: string; price: number; path: string };

// Sürekli yumuşak kayan (marquee) canlı piyasa şeridi.
export function LiveTicker({ items, onPressLabel, onPressItem }: { items: TickerItem[]; onPressLabel: () => void; onPressItem: (item: TickerItem) => void }) {
  const tx = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (width <= 0 || items.length < 2) return;
    const single = width / 2;
    const duration = (single / 45) * 1000; // ~45 px/sn
    tx.setValue(0);
    const anim = Animated.loop(Animated.timing(tx, { toValue: -single, duration, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }));
    anim.start();
    return () => anim.stop();
  }, [width, items.length, tx]);

  if (!items.length) return null;
  const doubled = [...items, ...items];

  return (
    <View style={styles.ticker}>
      <Pressable accessibilityLabel="Canlı piyasa hareketlerini aç" onPress={onPressLabel} style={styles.label}>
        <View style={styles.dot} /><Text style={styles.labelText}>CANLI</Text>
      </Pressable>
      <View style={styles.track}>
        <Animated.View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[styles.row, { transform: [{ translateX: tx }] }]}>
          {doubled.map((item, index) => (
            <Pressable accessibilityLabel={`${item.label} piyasa hareketini aç`} key={`${item.id}-${index}`} onPress={() => onPressItem(item)} style={styles.item}>
              <Text style={styles.text} numberOfLines={1}>{item.label}</Text>
              <Text style={styles.price}>{formatPrice(item.price)}</Text>
              <Text style={styles.bullet}>•</Text>
            </Pressable>
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticker: { height: 30, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#D9BD45', backgroundColor: '#FFF9E2', overflow: 'hidden' },
  label: { height: '100%', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, backgroundColor: colors.primary, zIndex: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, marginRight: 4, backgroundColor: colors.danger },
  labelText: { color: colors.ink, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 },
  track: { flex: 1, height: '100%', justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', height: 30, paddingLeft: spacing.sm },
  text: { color: colors.text, fontSize: 7, fontWeight: '700' },
  price: { color: colors.brandBlue, fontSize: 7, fontWeight: '900', marginLeft: 5 },
  bullet: { color: colors.primaryDark, fontSize: 8, paddingHorizontal: 7 },
});
