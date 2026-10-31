import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { Link, Stack } from 'expo-router';
import { StyleSheet } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { colors, radius, spacing } from '@/constants/theme';

export default function NotFoundScreen() {
  return (
    <ScreenSafeArea style={styles.screen}>
      <Stack.Screen options={{ title: 'Sayfa bulunamadı' }} />
      <Text style={styles.code}>404</Text>
      <Text style={styles.title}>Bu sayfa bulunamadı.</Text>
      <Text style={styles.description}>Bağlantı eski bir uygulama sürümüne ait olabilir.</Text>
      <Link href="/" style={styles.link}>Ana sayfaya dön</Link>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background },
  code: { color: colors.primaryDark, fontSize: 52, fontWeight: '900' },
  title: { color: colors.ink, fontSize: 18, fontWeight: '800', marginTop: spacing.sm },
  description: { maxWidth: 280, color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: spacing.sm },
  link: { color: colors.ink, fontSize: 12, fontWeight: '900', overflow: 'hidden', backgroundColor: colors.primary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, marginTop: spacing.xl },
});
