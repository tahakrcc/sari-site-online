import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useLocale } from '@/providers/LocaleProvider';
import { getLegalDocument, legalRouteToType, LEGAL_DOCUMENT_VERSION } from '@/lib/legal';

// Kullanım Koşulları / KVKK aydınlatma metnini uygulama içinde gösterir.
// /legal?type=terms veya /legal?type=privacy ile açılır.
export default function LegalScreen() {
  const router = useRouter();
  const { locale } = useLocale();
  const params = useLocalSearchParams<{ type?: string }>();
  const type = legalRouteToType[params.type ?? 'terms'] ?? 'terms';
  const doc = getLegalDocument(type, locale);

  return (
    <View style={styles.screen}>
      <MarketHeader title={doc.title} compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{doc.title}</Text>
        <Text style={styles.version}>Sürüm: {LEGAL_DOCUMENT_VERSION}</Text>
        <Text style={styles.body}>{doc.body}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  title: { color: colors.ink, fontSize: 18, fontWeight: '900' },
  version: { color: colors.subtle, fontSize: 11, fontWeight: '700', marginTop: 4, marginBottom: spacing.lg },
  body: { color: colors.text, fontSize: 13, lineHeight: 20 },
});
