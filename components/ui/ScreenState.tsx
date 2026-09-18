import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from './AppIcon';
import { colors, controlSize, spacing, typography } from '@/constants/theme';
import { useNetworkStatusOptional } from '@/providers/NetworkStatusProvider';

type Props = {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  description?: string;
  icon?: AppIconName;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
};

const OFFLINE_TITLE = 'Çevrimdışısın';
const OFFLINE_DESCRIPTION = 'İnternet bağlantısı yok. Bağlanınca içerik otomatik yüklenecek.';

export function ScreenState({ kind, title, description, icon, actionLabel, onAction, compact = false }: Props) {
  const { isOffline } = useNetworkStatusOptional();
  // Çevrimdışıyken "yükleniyor" sonsuz dönen bir spinner olarak kalmasın: kullanıcıya
  // neden beklediğini açıkça söyle. Bağlantı gelince sorgu reaktif olarak dolacağı için
  // spinner'a gerek kalmadan içerik gelir. empty/error durumları olduğu gibi gösterilir.
  const offlineLoading = kind === 'loading' && isOffline;
  const iconName = offlineLoading ? 'warning' : icon ?? (kind === 'error' ? 'warning' : 'info');
  return (
    <View accessibilityRole="summary" style={[styles.container, compact && styles.compact]}>
      {kind === 'loading' && !offlineLoading
        ? <ActivityIndicator size="small" color={colors.brandBlue} />
        : <View style={[styles.icon, (kind === 'error' || offlineLoading) && styles.errorIcon]}><AppIcon name={iconName} size={24} color={kind === 'error' || offlineLoading ? colors.danger : colors.brandBlue} /></View>}
      <Text style={styles.title}>{offlineLoading ? OFFLINE_TITLE : title}</Text>
      {offlineLoading ? <Text style={styles.description}>{OFFLINE_DESCRIPTION}</Text> : description ? <Text style={styles.description}>{description}</Text> : null}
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
