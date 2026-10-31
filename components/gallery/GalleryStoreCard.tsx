import { Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';

type Props = {
  title: string;
  category: string;
  description: string;
  price: string;
  actionLabel: string;
  actionDisabled?: boolean;
  active?: boolean;
  onPreview: () => void;
  onAction: () => void;
};

export function GalleryStoreCard({ title, category, description, price, actionLabel, actionDisabled = false, active = false, onPreview, onAction }: Props) {
  return <View style={[styles.card, active && styles.active]}>
    <View style={styles.top}>
      <View style={styles.icon}><AppIcon name={category.startsWith('Bina') ? 'document' : 'rare'} size={20} color={active ? colors.primaryDark : colors.brandBlue} /></View>
      <View style={styles.titleArea}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.category}>{category}</Text>
      </View>
      {active ? <Text style={styles.badge}>KULLANILIYOR</Text> : null}
    </View>
    <Text style={styles.description}>{description}</Text>
    <View style={styles.bottom}>
      <Text style={styles.price}>{price}</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title} ön izlemesi`} onPress={onPreview} style={styles.preview}>
          <AppIcon name="search" size={14} color={colors.brandBlue} />
          <Text style={styles.previewText}>ÖN İZLE</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title} ${actionLabel.toLocaleLowerCase('tr-TR')}`} disabled={actionDisabled} onPress={onAction} style={[styles.buy, actionDisabled && styles.disabled]}>
          <Text style={styles.buyText}>{actionLabel}</Text>
        </Pressable>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  active: { borderColor: '#D4AD00', backgroundColor: '#FFFBE8' },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF5F8' },
  titleArea: { flex: 1 },
  title: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  category: { color: colors.muted, fontSize: 10, marginTop: 3 },
  badge: { color: '#765D00', fontSize: 9, fontWeight: '900' },
  description: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: spacing.sm },
  bottom: { minHeight: 44, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  price: { color: colors.brandBlue, fontSize: 12, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  preview: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  previewText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  buy: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, backgroundColor: colors.brandBlue },
  buyText: { color: colors.surface, fontSize: 9, fontWeight: '900', textAlign: 'center' },
  disabled: { opacity: .45 },
});
