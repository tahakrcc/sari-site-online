import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation } from 'convex/react';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { allSeedListings, allSeedVehicles } from '@/lib/seedData';
import { seedPrivateConditions } from '@/data/privateConditions';
import { classifiedListings } from '@/data/classifieds';

// Admin: yerel statik katalogu bir kez Convex'e yükler. Tüm araçlar sistem
// mülkiyetinde başlar; gerçek oyuncular satın alabilir.
export default function AdminSeedScreen() {
  const router = useRouter();
  const importMarket = useMutation(api.seed.importMarket);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await importMarket({
        vehicles: allSeedVehicles as unknown as any[],
        listings: allSeedListings as unknown as any[],
        conditions: seedPrivateConditions as unknown as any,
        classifieds: classifiedListings as unknown as any[],
      });
      setResult(`${res.insertedVehicles} araç, ${res.insertedListings} vasıta ilanı, ${res.insertedConditions} ekspertiz ve ${res.insertedClassifieds} emlak/eşya ilanı yüklendi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yükleme başarısız.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Piyasa Verisi Yükle" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>Başlangıç kataloğu</Text>
          <Text style={styles.text}>
            {allSeedVehicles.length} araç ve {allSeedListings.length} ilan sunucuya yüklenecek. İşlem
            idempotenttir: daha önce yüklenenler atlanır, tekrar çalıştırmak güvenlidir.
          </Text>
        </View>

        {result ? <View style={[styles.banner, styles.success]}><Text style={styles.bannerText}>{result}</Text></View> : null}
        {error ? <View style={[styles.banner, styles.danger]}><Text style={styles.bannerText}>{error}</Text></View> : null}

        <Pressable onPress={run} disabled={busy} style={[styles.button, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>PİYASAYI YÜKLE</Text>}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg },
  card: { padding: spacing.lg, borderWidth: 1, borderTopWidth: 3, borderTopColor: colors.primary, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  text: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: spacing.sm },
  banner: { marginTop: spacing.md, padding: spacing.md, borderWidth: 1 },
  success: { borderColor: '#A7D4C2', backgroundColor: colors.successSoft },
  danger: { borderColor: '#E8BABA', backgroundColor: '#FFF5F5' },
  bannerText: { color: colors.text, fontSize: 11 },
  button: { height: 50, marginTop: spacing.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
});
