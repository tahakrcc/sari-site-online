import { StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminAuditLog } from '@/hooks/api';

const ACTION_LABELS: Record<string, string> = {
  grant_cash: 'BAKİYE',
  grant_xp: 'XP',
  set_level: 'SEVİYE',
  grant_vehicle: 'ARAÇ',
  set_role: 'ROL',
  broadcast: 'DUYURU',
};

// Ekonomiye yapılan tüm yönetici müdahalelerinin kalıcı kaydı.
export default function AdminAuditScreen() {
  const log = useAdminAuditLog();

  if (log === undefined) return <AdminShell title="Denetim Günlüğü" loading />;
  if (log === null) return <AdminShell title="Denetim Günlüğü" denied />;

  return (
    <AdminShell title="Denetim Günlüğü">
      <AdminSection
        title={`${log.length} kayıt`}
        hint="En yeni önce. Bu kayıtlar silinemez; para/XP/seviye/araç müdahalelerinin tamamı burada tutulur."
      >
        {log.map((entry) => {
          const isCash = entry.action === 'grant_cash';
          return (
            <View key={entry.id} style={styles.row}>
              <View style={styles.tagWrap}>
                <Text style={styles.tag}>{ACTION_LABELS[entry.action] ?? entry.action.toLocaleUpperCase('tr-TR')}</Text>
              </View>
              <View style={styles.copy}>
                <Text style={styles.title} numberOfLines={1}>
                  {entry.adminName}
                  {entry.targetName ? ` → ${entry.targetName}` : ''}
                </Text>
                <Text style={styles.detail} numberOfLines={2}>
                  {entry.amount !== undefined ? (isCash ? formatPrice(entry.amount) : `${entry.amount}`) : ''}
                  {entry.detail ? `${entry.amount !== undefined ? ' · ' : ''}${entry.detail}` : ''}
                  {entry.note ? ` · ${entry.note}` : ''}
                </Text>
              </View>
              <Text style={styles.date}>
                {new Date(entry.createdAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          );
        })}
        {log.length === 0 ? <Text style={styles.empty}>Henüz yönetici müdahalesi kaydedilmedi.</Text> : null}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  tagWrap: { width: 72 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', color: colors.surface, fontSize: 7, fontWeight: '900', backgroundColor: colors.brandBlue },
  copy: { flex: 1, minWidth: 0, marginHorizontal: spacing.sm },
  title: { color: colors.ink, fontSize: 10, fontWeight: '900' },
  detail: { color: colors.muted, fontSize: 8, lineHeight: 12, marginTop: 3 },
  date: { color: colors.subtle, fontSize: 8 },
  empty: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: spacing.lg },
});
