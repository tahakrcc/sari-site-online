import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';

// Satın alma anında ekranın üstüne "slam" ile inen altın damga. Bir kez oynar,
// kısa süre bekler ve solar. pointerEvents="none" → altındaki ekranı engellemez.
export function PurchaseStamp({ label = 'SATIN ALINDI', onDone }: { label?: string; onDone?: () => void }) {
  const scale = useRef(new Animated.Value(2.7)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      ]),
      Animated.delay(1150),
      Animated.timing(opacity, { toValue: 0, duration: 360, useNativeDriver: true }),
    ]);
    anim.start(({ finished }) => { if (finished) onDone?.(); });
    return () => anim.stop();
    // Yalnızca mount'ta oynar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View style={[styles.stamp, { opacity, transform: [{ scale }, { rotate: '-15deg' }] }]}>
        <View style={styles.inner}>
          <Text style={styles.text}>{label}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const GOLD = '#E0A400';

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  stamp: {
    paddingHorizontal: 26,
    paddingVertical: 14,
    borderWidth: 4,
    borderColor: GOLD,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 233, 121, 0.18)',
  },
  inner: {
    borderWidth: 1.5,
    borderColor: GOLD,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  text: { color: GOLD, fontSize: 30, fontWeight: '900', letterSpacing: 2 },
});
