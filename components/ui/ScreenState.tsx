import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from './AppIcon';
import { colors, controlSize, spacing, typography } from '@/constants/theme';

type Props = {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  description?: string;
  icon?: AppIconName;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
};

export function ScreenState({ kind, title, description, icon, actionLabel, onAction, compact = false }: Props) {
  const iconName = icon ?? (kind === 'error' ? 'warning' : 'info');
  return (
    <View accessibilityRole="summary" style={[styles.container, compact && styles.compact]}>
      {kind === 'loading'
        ? <ActivityIndicator size="small" color={colors.brandBlue} />
        : <View style={[styles.icon, kind === 'error' && styles.errorIcon]}><AppIcon name={iconName} size={24} color={kind === 'error' ? colors.danger : colors.brandBlue} /></View>}
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {actionLabel && onAction ? <Pressable accessibilityRole="button" onPress={onAction} style={({ pressed }) => [styles.action, pressed && styles.pressed]}><Text style={styles.actionText}>{actionLabel}</Text></Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  compact: { paddingVertical: spacing.xl },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.infoSoft },
  errorIcon: { backgroundColor: '#FFF1F1' },
  title: { color: colors.ink, fontSize: typography.bodyStrong, fontWeight: '800', textAlign: 'center', marginTop: spacing.md },
  description: { color: colors.muted, fontSize: typography.caption, lineHeight: 17, textAlign: 'center', marginTop: spacing.sm },
  action: { minHeight: controlSize.touch, justifyContent: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.xl, backgroundColor: colors.brandBlue },
  actionText: { color: colors.surface, fontSize: typography.caption, fontWeight: '900' },
  pressed: { opacity: 0.72 },
});
