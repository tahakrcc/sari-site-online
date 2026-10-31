import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

export function MarketPulse({ value, rising, children }: { value: number; rising: boolean; children: ReactNode }) {
  const pulse = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (reducedMotion) return;
    pulse.value = withSequence(withTiming(1, { duration: 150 }), withTiming(0, { duration: 450 }));
  }, [value, reducedMotion, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <View style={styles.wrap}>
    <Animated.View pointerEvents="none" style={[styles.flash, { backgroundColor: rising ? '#C8F5E6' : '#FFE0E4' }, style]} />
    {children}
  </View>;
}
const styles = StyleSheet.create({ wrap: { position: 'relative' }, flash: { ...StyleSheet.absoluteFill, borderRadius: 8 } });
