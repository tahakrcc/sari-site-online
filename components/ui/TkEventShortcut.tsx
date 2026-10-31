import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';
import * as Haptics from 'expo-haptics';
import { api } from '@/convex/_generated/api';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedText as Text } from './LocalizedText';

const coin = require('@/assets/images/currencies/tk-token.png');

export function TkEventShortcut({ enabled }: { enabled: boolean }) {
  const router = useSafeRouter();
  const now = useMinuteNow();
  const features = useQuery(api.releaseFeatures.publicState, enabled ? {} : 'skip');
  const data = useQuery(api.weeklyBrandMissions.status, enabled ? { refreshKey: now } : 'skip');
  if (!enabled || !features?.tkEvent || data === null) return null;
  const ready = data?.missions.filter(mission => mission.progress >= mission.target && !mission.claimed).length ?? 0;

  const open = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    router.push('/tk-event' as never);
  };

  return <View pointerEvents="box-none" style={styles.anchor}>
    <Pressable accessibilityRole="button"
      accessibilityLabel={ready > 0 ? `TK Jetonu etkinliğini aç, ${ready} ödül hazır` : 'TK Jetonu etkinliğini aç'}
      hitSlop={8} pressRetentionOffset={12} onPress={open}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Image source={coin} style={styles.coin} />
      <View style={styles.ribbon}><Text style={styles.ribbonText}>ETKİNLİK</Text></View>
      {ready > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{ready}</Text></View> : <View style={styles.spark}><Text style={styles.sparkText}>✦</Text></View>}
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', bottom: 154, right: 13, zIndex: 31, width: 62, height: 62 },
  button: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: '#102D27', borderWidth: 2, borderColor: '#E1B64C', shadowColor: '#9F7113', shadowOpacity: 0.35, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 7, transform: [{ scale: 1 }] },
  pressed: { transform: [{ scale: 0.96 }], backgroundColor: '#183A32' },
  coin: { width: 44, height: 44 },
  ribbon: { position: 'absolute', bottom: -7, paddingHorizontal: 7, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E1B64C', borderWidth: 1, borderColor: '#FFF0B1' },
  ribbonText: { color: '#102D27', fontSize: 7, lineHeight: 9, fontWeight: '900', letterSpacing: 0.7 },
  badge: { position: 'absolute', top: -7, right: -7, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: '#D92D39', borderWidth: 2, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFF', fontSize: 11, lineHeight: 14, fontWeight: '900' },
  spark: { position: 'absolute', top: -5, right: -4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF7D6', borderWidth: 1, borderColor: '#E1B64C' },
  sparkText: { color: '#B77700', fontSize: 13, lineHeight: 15, fontWeight: '900' },
});
