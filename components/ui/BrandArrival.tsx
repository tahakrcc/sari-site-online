import { useEffect, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

// One entrance per mounted screen. No perpetual loop while typing or loading.
export function BrandArrival({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const entry = useSharedValue(reduced ? 1 : 0);
  const light = useSharedValue(0);
  useEffect(() => {
    entry.set(withTiming(1, { duration: 420, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    if (!reduced) light.set(withDelay(150, withSequence(
      withTiming(1, { duration: 280 }), withTiming(0, { duration: 650 }),
    )));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { cancelAnimation(entry); cancelAnimation(light); entry.set(1); light.set(0); }
    });
    return () => { subscription.remove(); cancelAnimation(entry); cancelAnimation(light); };
  }, [entry, light, reduced]);
  const entrance = useAnimatedStyle(() => ({
    opacity: entry.get(), transform: [{ translateY: reduced ? 0 : (1 - entry.get()) * 8 }],
  }));
  const illumination = useAnimatedStyle(() => ({ opacity: light.get() * 0.65 }));
  return <Animated.View style={[styles.frame, entrance]}>
    {children}
    <View style={styles.divider} pointerEvents="none">
      <Animated.View style={[styles.light, illumination]} />
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  frame: { alignSelf: 'center', alignItems: 'center' },
  divider: { height: 1, width: 72, backgroundColor: 'rgba(197,163,91,0.16)', marginTop: 12 },
  light: { position: 'absolute', top: 0, left: 12, right: 12, height: 1, backgroundColor: '#D7B568', shadowColor: '#D7B568', shadowOpacity: 0.8, shadowRadius: 5 },
});
