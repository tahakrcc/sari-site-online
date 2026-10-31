import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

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
  const router = useSafeRouter();
  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title={title} compact onBack={() => router.back()} />
      {denied ? (
        <View style={styles.center}>
          <ScreenState
            kind="empty"
            icon="lock"
            title="Admin doğrulaması gerekli"
            description="Bu ekran web yönetim paneline taşındı. Profil → Yönetici Girişi bölümünden geçici kod üretin."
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
    </ScreenSafeArea>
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  container: { width: '100%', maxWidth: 1040, alignSelf: 'center', gap: spacing.md },
  section: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  sectionHint: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4 },
  sectionBody: { marginTop: spacing.md, gap: spacing.sm },
});
