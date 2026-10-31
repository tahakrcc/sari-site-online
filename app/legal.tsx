import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useLocale } from '@/providers/LocaleProvider';
import { getLegalDocument, legalRouteToType, LEGAL_DOCUMENT_VERSION, type LegalContentType } from '@/lib/legal';

const tabs: Array<{ type: LegalContentType; label: string }> = [
  { type: 'terms', label: 'Koşullar' },
  { type: 'privacy_notice', label: 'Gizlilik / KVKK' },
  { type: 'support_policy', label: 'Destek' },
];

// Kullanım Koşulları / KVKK aydınlatma metnini uygulama içinde gösterir.
// /legal?type=terms veya /legal?type=privacy ile açılır.
export default function LegalScreen() {
  const router = useSafeRouter();
  const { locale } = useLocale();
  const params = useLocalSearchParams<{ type?: string }>();
  const type = legalRouteToType[params.type ?? 'terms'] ?? 'terms';
  const doc = getLegalDocument(type, locale);

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title={doc.title} compact hideActions onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.tabs}>
          {tabs.map((tab) => <Pressable key={tab.type} accessibilityRole="tab" accessibilityState={{ selected: type === tab.type }} onPress={() => router.setParams({ type: tab.type === 'privacy_notice' ? 'privacy' : tab.type === 'support_policy' ? 'support' : 'terms' })} style={[styles.tab, type === tab.type && styles.tabActive]}><Text style={[styles.tabText, type === tab.type && styles.tabTextActive]}>{tab.label}</Text></Pressable>)}
        </View>
        <Text style={styles.title}>{doc.title}</Text>
        <Text style={styles.version}>Sürüm: {LEGAL_DOCUMENT_VERSION}</Text>
        <Text style={styles.body}>{doc.body}</Text>
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xl },
  tab: { flex: 1, flexBasis: 120, minHeight: 42, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.brandBlue },
  tabText: { color: colors.muted, fontSize: 9, fontWeight: '800', textAlign: 'center' },
  tabTextActive: { color: colors.surface },
  title: { color: colors.ink, fontSize: 18, fontWeight: '900' },
  version: { color: colors.subtle, fontSize: 11, fontWeight: '700', marginTop: 4, marginBottom: spacing.lg },
  body: { color: colors.text, fontSize: 13, lineHeight: 20 },
});
