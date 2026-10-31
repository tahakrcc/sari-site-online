import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

const RAYS = Array.from({ length: 10 }, (_, index) => {
  const angle = index * Math.PI / 5;
  return { x: Math.cos(angle), y: Math.sin(angle), angle: `${index * 36 + 90}deg` };
});

function Ray({ progress, x, y, angle }: { progress: SharedValue<number>; x: number; y: number; angle: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 0.35, 0.8, 1], [0, 0, 1, 0.45, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: x * interpolate(progress.value, [0, 1], [4, 100]) },
      { translateY: y * interpolate(progress.value, [0, 1], [4, 82]) },
      { rotate: angle },
      { scaleY: interpolate(progress.value, [0, 0.3, 1], [0.4, 1.25, 0.3]) },
    ],
  }));
  return <Animated.View style={[styles.ray, style]} />;
}

export function ChestBurstEffect({ reducedMotion }: { reducedMotion: boolean }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    progress.set(withDelay(250, withTiming(1, { duration: 1450, easing: Easing.out(Easing.cubic) })));
    return () => cancelAnimation(progress);
  }, [progress, reducedMotion]);

  const flash = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 0.22, 0.5, 1], [0, 0, 1, 0.38, 0], Extrapolation.CLAMP),
    transform: [{ scaleX: interpolate(progress.value, [0, 0.24, 1], [0.1, 1, 1.2]) }],
  }));
  const verticalFlash = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 0.22, 0.5, 1], [0, 0, 0.9, 0.25, 0], Extrapolation.CLAMP),
    transform: [{ scaleY: interpolate(progress.value, [0, 0.24, 1], [0.1, 1, 1.1]) }],
  }));

  if (reducedMotion) return null;
  return <View pointerEvents="none" accessible={false} style={styles.origin}>
    <Animated.View style={[styles.flash, flash]} />
    <Animated.View style={[styles.verticalFlash, verticalFlash]} />
    {RAYS.map((ray, index) => <Ray key={index} progress={progress} {...ray} />)}
  </View>;
}

const styles = StyleSheet.create({
  origin: { position: 'absolute', top: '50%', left: '50%', width: 1, height: 1, zIndex: 2 },
  flash: { position: 'absolute', left: -105, top: -2, width: 210, height: 4, borderRadius: 2, backgroundColor: '#FFF1BC', shadowColor: '#F5C35C', shadowOpacity: 0.9, shadowRadius: 16 },
  verticalFlash: { position: 'absolute', left: -2, top: -75, width: 4, height: 150, borderRadius: 2, backgroundColor: '#FFF1BC' },
  ray: { position: 'absolute', left: -1, top: -15, width: 3, height: 30, borderRadius: 2, backgroundColor: '#FFD17A', shadowColor: '#F5C35C', shadowOpacity: 0.8, shadowRadius: 7 },
});
