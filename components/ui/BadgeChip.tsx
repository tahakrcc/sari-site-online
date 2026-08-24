import { StyleSheet, View, ViewStyle, TextStyle } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { badgeById, type BadgeDef } from '@/data/badges';

export function BadgeGlyph({ badge, size = 14, color = '#9A6E00' }: { badge: BadgeDef; size?: number; color?: string }) {
  if (badge.rank) {
    const diameter = Math.round(size * 1.35);
    return (
      <View style={[styles.rankMedal, { width: diameter, height: diameter, borderRadius: diameter / 2, borderColor: color }]}>
        <Text style={[styles.rankNumber, { color, fontSize: Math.max(7, Math.round(size * 0.72)) }]}>{badge.rank}</Text>
      </View>
    );
  }
  return <AppIcon name={badge.icon as AppIconName} size={size} color={color} />;
}

// Takılı rozeti kaliteli vektör ikon (+ isteğe bağlı etiket) olarak gösteren ortak
// bileşen. Rozet yoksa hiçbir şey render etmez.
export function BadgeChip({
  badgeId,
  showLabel = true,
  size = 10,
  style,
  textStyle,
}: {
  badgeId?: string | null;
  showLabel?: boolean;
  size?: number;
  style?: ViewStyle;
  textStyle?: TextStyle;
}) {
  const badge = badgeById(badgeId);
  if (!badge) return null;
  return (
    <View style={[styles.chip, style]}>
      <BadgeGlyph badge={badge} size={size} />
      {showLabel ? <Text style={[styles.label, textStyle]}>{badge.label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF4D6',
    borderWidth: 1,
    borderColor: '#E4C766',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  label: { color: '#9A6E00', fontSize: 9, fontWeight: '900' },
  rankMedal: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, backgroundColor: '#FFF9E2' },
  rankNumber: { fontWeight: '900', lineHeight: undefined },
});
