import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { api } from '@/convex/_generated/api';
import type { Doc } from '@/convex/_generated/dataModel';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { useSafeRouter } from '@/lib/navigation';
import { normalizeRoutePath } from '@/lib/navigationPolicy';
import { useAppResume } from '@/providers/AppLifecycleProvider';

type Notice = Doc<'notifications'>;

export function ForegroundNotificationBanner() {
  const latest = useQuery(api.notifications.latestForBanner);
  const markRead = useMutation(api.notifications.markRead);
  const router = useSafeRouter();
  const pathname = usePathname();
  const { resuming, sequence } = useAppResume();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [queue, setQueue] = useState<Notice[]>([]);
  const seenAt = useRef<number | null>(null);
  const entrance = useSharedValue(0);
  const current = queue[0];

  useEffect(() => {
    if (!resuming) return;
    seenAt.current = null;
    setQueue([]);
  }, [resuming, sequence]);

  useEffect(() => {
    if (!latest || resuming || AppState.currentState !== 'active') return;
    const newest = latest[0]?._creationTime ?? 0;
    if (seenAt.current === null) {
      // First snapshot after launch/resume is history, regardless of device clock skew.
      seenAt.current = newest;
      return;
    }
    const fresh = latest.filter((item) => item._creationTime > seenAt.current!
      && !(item.type === 'message'
        && normalizeRoutePath(item.targetPath ?? '/messages') === normalizeRoutePath(pathname)));
    seenAt.current = Math.max(seenAt.current, newest);
    if (fresh.length) setQueue((previous) => {
      const next = [...previous];
      for (const item of fresh.reverse()) {
        const duplicate = next.findIndex((queued) => queued.targetPath && queued.targetPath === item.targetPath);
        if (duplicate >= 0) next[duplicate] = item;
        else next.push(item);
      }
      return next.slice(0, 3);
    });
  }, [latest, pathname, resuming]);

  useEffect(() => {
    if (!current) return;
    entrance.set(reducedMotion ? 1 : 0);
    entrance.set(withTiming(1, { duration: reducedMotion ? 0 : 260, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    const timer = setTimeout(() => setQueue((items) => items.slice(1)), 5_000);
    return () => clearTimeout(timer);
  }, [current?._id, entrance, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: entrance.get(),
    transform: [{ translateY: reducedMotion ? 0 : -18 * (1 - entrance.get()) }],
  }));

  if (!current || resuming) return null;
  const target = current.targetPath?.startsWith('/') && !current.targetPath.startsWith('//')
    ? current.targetPath : '/notifications';
  return <Animated.View style={[styles.position, { top: insets.top + (Platform.OS === 'ios' ? 32 : spacing.sm), left: Math.max(12, insets.left + 12), right: Math.max(12, insets.right + 12) }, animatedStyle]}>
    <View style={styles.banner}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${current.title}: ${current.message}. Aç`}
        onPress={() => {
          void markRead({ notificationId: current._id }).catch(() => undefined);
          setQueue([]);
          router.push(target as never);
        }} style={styles.main}>
        <View style={styles.icon}><AppIcon name={current.type === 'message' ? 'message' : 'bell'} size={19} color={colors.brandBlueDark} /></View>
        <View style={styles.copy}><Text style={styles.title} numberOfLines={1}>{current.title}</Text>
          <Text style={styles.message} numberOfLines={1}>{current.message}</Text></View>
        <AppIcon name="right" size={16} color="#75828A" />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Bildirimi kapat" onPress={() => setQueue((items) => items.slice(1))} style={styles.close}>
        <AppIcon name="close" size={16} color="#75828A" />
      </Pressable>
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  position: { position: 'absolute', zIndex: 900, boxShadow: '0 8px 24px rgba(0,0,0,0.18)' },
  banner: { minHeight: 64, flexDirection: 'row', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E5E7', borderRadius: 16, overflow: 'hidden' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingLeft: 12, gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#EAF4F8', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: '#18242B', fontWeight: '700', fontSize: 13 },
  message: { color: '#58666E', fontSize: 12, lineHeight: 17 },
  close: { width: 42, justifyContent: 'center', alignItems: 'center' },
});
