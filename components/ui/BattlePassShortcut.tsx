import { Image, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedText as Text } from './LocalizedText';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

const badge = require('@/assets/images/badges-v1/bp-season-one.png');

export function BattlePassShortcut({ enabled }: { enabled: boolean }) {
  const router = useSafeRouter();
  const features = useQuery(api.releaseFeatures.publicState, enabled ? {} : 'skip');
  if (!enabled || !features?.battlePass) return null;
  return <View pointerEvents="box-none" style={styles.anchor}>
    <Pressable accessibilityRole="button" accessibilityLabel="Battle Pass'i aç"
      hitSlop={6} onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        router.push('/battle-pass' as never);
      }} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Image source={badge} style={styles.badge} resizeMode="contain" />
      <View style={styles.ribbon}><Text style={styles.ribbonText}>BP</Text></View>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', bottom: 231, right: 13, zIndex: 31, width: 62, height: 62 },
  button: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: '#102D27', borderWidth: 2, borderColor: '#D8B96B', shadowColor: '#8C682E', shadowOpacity: 0.3, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 7 },
  pressed: { transform: [{ scale: 0.96 }], backgroundColor: '#183A32' },
  badge: { width: 53, height: 53 },
  ribbon: { position: 'absolute', bottom: -7, minWidth: 28, height: 16, borderRadius: 8, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D8B96B', borderWidth: 1, borderColor: '#F8E8AF' },
  ribbonText: { color: '#102D27', fontSize: 8, lineHeight: 10, fontWeight: '900', letterSpacing: 0.8 },
});
