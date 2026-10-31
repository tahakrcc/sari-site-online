import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useConvexConnectionState } from 'convex/react';

import { StartupScreen } from '@/components/ui/AuthPresentation';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';
import { notificationResponseCheckedSince, notificationTappedSince } from '@/lib/notificationTap';
import { useSafeRouter } from '@/lib/navigation';
import { useAppResume } from '@/providers/AppLifecycleProvider';

export function AppResumeGate() {
  const { sequence, resumedAt, resuming, finishResume } = useAppResume();
  const connection = useConvexConnectionState();
  const router = useSafeRouter();
  const [timedOut, setTimedOut] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!resuming) return;
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), 8_000);
    return () => clearTimeout(timer);
  }, [resuming, sequence, retry]);

  useEffect(() => {
    if (!resuming || !connection.isWebSocketConnected) return;
    const startedAt = performance.now();
    const timer = setInterval(() => {
      if (performance.now() - startedAt < 650) return;
      if (!notificationResponseCheckedSince(resumedAt) && performance.now() - startedAt < 2_500) return;
      clearInterval(timer);
      // A push tap wins over the normal return-to-home route.
      if (!notificationTappedSince(resumedAt)) router.dismissTo('/');
      finishResume(sequence);
    }, 100);
    return () => clearInterval(timer);
  }, [connection.isWebSocketConnected, finishResume, resumedAt, resuming, router, sequence]);

  if (!resuming) return null;
  return <View style={styles.overlay}>
    <StartupScreen label={timedOut ? 'Bağlantı kurulamadı. Ağ bağlantını kontrol et.' : 'Oyun güncelleniyor…'} />
    {timedOut && <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retry}>
      <Text style={styles.retryText}>TEKRAR DENE</Text>
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20_000, elevation: 200, backgroundColor: '#101216' },
  retry: { position: 'absolute', bottom: 80, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 14, backgroundColor: colors.primary },
  retryText: { color: colors.ink, fontWeight: '900' },
});
