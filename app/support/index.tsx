import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, radius, spacing } from '@/constants/theme';

export default function GameSupportScreen() {
  const router = useSafeRouter();

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Oyuna Destek" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}><AppIcon name="message" size={28} color={colors.surface} /></View>
          <Text style={styles.eyebrow}>ÖZEL DESTEK HATTI</Text>
          <Text style={styles.title}>Bir sorun mu var?</Text>
          <Text style={styles.description}>
            İlan, ödeme, ödül, hesap veya oyunla ilgili başka bir konuda doğrudan yöneticiye yazabilirsin.
          </Text>
        </View>

        <View style={styles.notice}>
          <AppIcon name="shield" size={20} color={colors.success} />
          <Text style={styles.noticeText}>Mesajlarını yalnızca sen ve yetkili oyun yöneticileri görebilir.</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Adminle iletişime geç"
          onPress={() => router.push('/support/new')}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <AppIcon name="message" size={19} color={colors.surface} />
          <Text style={styles.buttonText}>ADMİNLE İLETİŞİME GEÇ</Text>
          <AppIcon name="right" size={17} color={colors.surface} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Önceki destek konuşmalarını aç"
          onPress={() => router.push({ pathname: '/(tabs)/messages', params: { tab: 'support' } })}
          style={({ pressed }) => [styles.history, pressed && styles.pressed]}
        >
          <Text style={styles.historyText}>Önceki destek konuşmalarım</Text>
          <AppIcon name="right" size={15} color={colors.subtle} />
        </Pressable>
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  hero: { padding: spacing.xl, borderRadius: radius.md, backgroundColor: colors.ink, alignItems: 'flex-start' },
  heroIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginBottom: spacing.lg },
  eyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.surface, fontSize: 20, fontWeight: '900', marginTop: 6 },
  description: { color: '#C6CDD1', fontSize: 11, lineHeight: 17, marginTop: spacing.sm },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#BFDCCE', backgroundColor: colors.successSoft },
  noticeText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  button: { paddingVertical: 8, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, backgroundColor: colors.brandBlue },
  buttonText: { flexShrink: 1, flex: 1, color: colors.surface, fontSize: 10, fontWeight: '900', textAlign: 'center', letterSpacing: 0.4 },
  history: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  historyText: { color: colors.ink, fontSize: 10, fontWeight: '800' },
  pressed: { opacity: 0.72 },
});
