import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { BrandHeaderLogo } from './BrandMark';
import { BrandArrival } from './BrandArrival';
import { LocalizedText as Text } from './LocalizedText';

const ease = Easing.bezier(0.23, 1, 0.32, 1);

// A finite entrance: typing and returning from the background never replay it.
export function AuthFormArrival({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    progress.set(withDelay(reduced ? 0 : 100, withTiming(1, { duration: reduced ? 0 : 280, easing: ease })));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { cancelAnimation(progress); progress.set(1); }
    });
    return () => { subscription.remove(); cancelAnimation(progress); };
  }, [progress, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ translateY: reduced ? 0 : 6 * (1 - progress.get()) }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function AuthBackdrop({ dark = false }: { dark?: boolean }) {
  const reduced = useReducedMotion();
  const light = useSharedValue(0);
  useEffect(() => {
    if (!reduced) light.set(withTiming(1, { duration: 1800, easing: ease }));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { cancelAnimation(light); light.set(1); }
    });
    return () => { subscription.remove(); cancelAnimation(light); };
  }, [light, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: reduced ? 0 : -18 + light.get() * 18 }], opacity: reduced ? 0.7 : 0.5 + light.get() * 0.2 }));
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
    <Animated.View style={[styles.glow, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 400 360" preserveAspectRatio="none">
        <Defs><RadialGradient id="authLight" cx="65%" cy="15%" rx="65%" ry="70%"><Stop offset="0" stopColor="#D7B568" stopOpacity={dark ? 0.14 : 0.20} /><Stop offset="1" stopColor="#D7B568" stopOpacity={0} /></RadialGradient></Defs>
        <Rect width="400" height="360" fill="url(#authLight)" />
      </Svg>
    </Animated.View>
  </View>;
}

export function StartupScreen({ label }: { label: string }) {
  const { width } = useWindowDimensions();
  const logoWidth = Math.min(width * 0.68, 280);
  return <View style={styles.startup}>
    <AuthBackdrop dark />
    <BrandArrival><BrandHeaderLogo height={logoWidth / 3.2} style={{ width: logoWidth, height: logoWidth / 3.2, marginLeft: 0 }} /></BrandArrival>
    <View style={styles.status} accessibilityLiveRegion="polite">
      <ActivityIndicator color="#D7B568" size="small" />
      <Text style={styles.label}>{label}</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  startup: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#101216', paddingHorizontal: 24 },
  status: { alignItems: 'center', gap: 14, marginTop: 32 },
  label: { color: '#B9B5A9', fontSize: 12, textAlign: 'center' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
});
