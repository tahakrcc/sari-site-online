import { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';

// Admin ekranlarının ortak kabuğu. Panel web'de de kullanıldığı için içerik
// geniş ekranlarda ortalanır ve okunabilir bir azami genişlikte tutulur.
export function AdminShell({
  title,
  loading,
  denied,
  children,
}: {
  title: string;
  loading?: boolean;
  denied?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <View style={styles.screen}>
      <MarketHeader title={title} compact onBack={() => router.back()} />
      {denied ? (
        <View style={styles.center}>
          <ScreenState
            kind="empty"
            icon="lock"
            title="Admin doğrulaması gerekli"
            description="Owner/admin rolü ve bu oturum için geçerli authenticator MFA doğrulaması gerekir. Profil → Yönetim Merkezi yolunu kullanın."
          />
        </View>
      ) : loading ? (
        <View style={styles.center}>
          <ScreenState kind="loading" title="Panel yükleniyor" description="Yönetim verileri getiriliyor." />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.container}>{children}</View>
        </ScrollView>
      )}
    </View>
  );
}

// Panel içinde tekrar eden başlıklı bölüm.
export function AdminSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

// Sayısal gösterge kutusu.
export function AdminStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, accent && styles.statValueAccent]}>{value}</Text>
    </View>
  );
}

// Panel içi gezinme satırı.
export function AdminLink({ title, description, onPress }: { title: string; description: string; onPress: () => void }) {
  return (
    <View style={styles.linkRow}>
      <View style={styles.linkIcon}>
        <AppIcon name="shield" size={18} color={colors.brandBlue} />
      </View>
      <View style={styles.linkCopy}>
        <Text style={styles.linkTitle}>{title}</Text>
        <Text style={styles.linkText}>{description}</Text>
      </View>
      <Text onPress={onPress} style={styles.linkAction}>
        AÇ
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  container: { width: '100%', maxWidth: 1040, alignSelf: 'center', gap: spacing.md },
  section: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  sectionHint: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4 },
  sectionBody: { marginTop: spacing.md, gap: spacing.sm },
  stat: { flexGrow: 1, flexBasis: 150, minHeight: 62, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  statLabel: { color: colors.subtle, fontSize: 7, fontWeight: '900', letterSpacing: 0.6 },
  statValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 5 },
  statValueAccent: { color: colors.brandBlue },
  linkRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  linkIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F1F7FA' },
  linkCopy: { flex: 1, marginLeft: spacing.md },
  linkTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  linkText: { color: colors.muted, fontSize: 8, marginTop: 3 },
  linkAction: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
