import { Image, StyleSheet, View, ViewStyle, TextStyle } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { badgeById, type BadgeDef } from '@/data/badges';
import { BADGE_ART, BADGE_RARITIES } from '@/data/badgeVisuals';

export function BadgeGlyph({ badge, size = 14, color = '#9A6E00' }: { badge: BadgeDef; size?: number; color?: string }) {
  const art = BADGE_ART[badge.id];
  if (art) return <Image source={art.image} style={{ width: size, height: size }} resizeMode="contain" />;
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

// Takılı rozeti üretilmiş görseliyle (+ isteğe bağlı etiket) gösteren ortak bileşen.
export function BadgeChip({
  badgeId,
  showLabel = true,
  size = 16,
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
  const rarity = BADGE_RARITIES[BADGE_ART[badge.id]?.rarity ?? 'common'];
  return (
    <View style={[styles.chip, { backgroundColor: rarity.background, borderColor: rarity.color }, style]}>
      <BadgeGlyph badge={badge} size={size} />
      {showLabel ? <Text style={[styles.label, { color: rarity.color }, textStyle]}>{badge.label}</Text> : null}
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
