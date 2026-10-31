import { useQuery } from 'convex/react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/convex/_generated/api';
import { colors } from '@/constants/theme';
import { shortcutTheme } from '@/constants/shortcutTheme';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { useSafeRouter } from '@/lib/navigation';
import { AppIcon } from './AppIcon';
import { LocalizedText as Text } from './LocalizedText';

export function DailyDuelShortcut({ enabled = true, inline = false }: { enabled?: boolean; inline?: boolean }) {
  const router = useSafeRouter();
  const now = useMinuteNow();
  const summary = useQuery(api.dailyDuels.shortcut, enabled ? { now } : 'skip');
  const remaining = summary?.paidVotesRemaining ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Günlük araç düellosunu aç${remaining ? `, ${remaining} ödüllü oy kaldı` : ''}`}
      onPress={() => router.push('/daily-duel' as never)}
      style={({ pressed }) => [styles.button, inline && styles.inlineButton, pressed && styles.pressed, inline && pressed && styles.inlinePressed]}
    >
      <View style={[styles.iconWrap, inline && styles.iconDisc]}><AppIcon name="duel" size={22} color={inline ? '#CEBAFF' : colors.ink} /></View>
      <Text style={[styles.label, inline && styles.inlineLabel]}>{inline ? 'Düello' : 'DÜELLO'}</Text>
      {remaining > 0 ? <View style={[styles.badge, inline && { top: -6, right: -3 }]}><Text style={styles.badgeText}>{remaining}</Text></View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute', bottom: 218, right: 12, zIndex: 30, elevation: 2,
    width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#D8BC52', backgroundColor: colors.surface,
    shadowColor: '#000000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.07, shadowRadius: 3,
  },
  inlineButton: { width: 112, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, position: 'relative', bottom: 0, right: 0, backgroundColor: '#162F43', borderWidth: 1, borderColor: '#527086', shadowColor: '#102436', shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  inlineLabel: { color: shortcutTheme.foreground, fontWeight: '700', fontSize: 13, letterSpacing: 0, marginTop: 0 },
  inlinePressed: { backgroundColor: '#294A63', opacity: 0.9 },
  pressed: { transform: [{ scale: 0.96 }], borderColor: colors.primaryDark, backgroundColor: '#FFF9E5' },
  iconDisc: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  iconWrap: { alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.ink, fontSize: 7, fontWeight: '900', letterSpacing: 0.35, marginTop: 1 },
  badge: {
    position: 'absolute', top: -5, right: -3, minWidth: 21, height: 21, paddingHorizontal: 4,
    borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 2,
    borderColor: colors.surface, backgroundColor: colors.primary,
  },
  badgeText: { color: colors.ink, fontSize: 9, fontWeight: '900' },
});
