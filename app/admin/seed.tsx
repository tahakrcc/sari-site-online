import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useAdminMutations } from '@/hooks/api';
import { allSeedListings, allSeedVehicles } from '@/lib/seedData';
import { seedPrivateConditions } from '@/data/privateConditions';
import { SystemListingPhotoGenerator, SystemListingPhotoGeneratorHandle } from '@/components/admin/SystemListingPhotoGenerator';

// Admin: yerel statik katalogu bir kez Convex'e yükler. Tüm araçlar sistem
// mülkiyetinde başlar; gerçek oyuncular satın alabilir.
export default function AdminSeedScreen() {
  const router = useRouter();
  const { importMarket } = useAdminMutations();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photoGeneratorRef = useRef<SystemListingPhotoGeneratorHandle>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await importMarket({
        vehicles: allSeedVehicles as unknown as any[],
        listings: allSeedListings as unknown as any[],
        conditions: seedPrivateConditions as unknown as any,
      });
      const photos = await photoGeneratorRef.current?.generateMissing();
      setResult(`${res.insertedVehicles} yeni araç eklendi, ${res.updatedVehicles} sistem aracı güncellendi. ${res.insertedListings} yeni ilan, ${res.updatedListings} ilan güncellendi. ${res.insertedConditions} ekspertiz. ${photos?.listingCount ?? 0} sistem ilanına ${photos?.photoCount ?? 0} adet 3D fotoğraf çekildi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yükleme başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const repairPhotos = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const photos = await photoGeneratorRef.current?.generateMissing();
      setResult(photos?.listingCount ? `${photos.listingCount} sistem ilanına ${photos.photoCount} adet 3D fotoğraf çekildi.` : 'Fotoğrafı eksik sistem ilanı bulunmuyor.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sistem fotoğrafları üretilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const regeneratePhotos = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const photos = await photoGeneratorRef.current?.regenerateAll();
      setResult(`${photos?.listingCount ?? 0} sistem ilanının ${photos?.photoCount ?? 0} adet 3D fotoğrafı yeniden çekildi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sistem fotoğrafları yeniden üretilemedi.');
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

        <SystemListingPhotoGenerator ref={photoGeneratorRef} />

        <Pressable onPress={run} disabled={busy} style={[styles.button, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>PİYASAYI YÜKLE + FOTOĞRAFLARI ÇEK</Text>}
        </Pressable>
        <Pressable onPress={repairPhotos} disabled={busy} style={[styles.secondaryButton, busy && styles.disabled]}>
          <Text style={styles.secondaryButtonText}>EKSİK SİSTEM FOTOĞRAFLARINI TAMAMLA</Text>
        </Pressable>
        <Pressable onPress={regeneratePhotos} disabled={busy} style={[styles.secondaryButton, busy && styles.disabled]}>
          <Text style={styles.secondaryButtonText}>TÜM SİSTEM FOTOĞRAFLARINI YENİDEN ÇEK</Text>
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
  secondaryButton: { height: 48, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  secondaryButtonText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
});
