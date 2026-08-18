import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminMutations } from '@/hooks/api';
import { useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';

const DURATIONS = [
  { label: '1 saat', ms: 60 * 60 * 1000 },
  { label: '6 saat', ms: 6 * 60 * 60 * 1000 },
  { label: '24 saat', ms: 24 * 60 * 60 * 1000 },
  { label: '3 gün', ms: 3 * 24 * 60 * 60 * 1000 },
];

export default function NewAuctionScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const vehicles = useAllVehicles();
  const { createAuction } = useAdminMutations();

  // Admin sistem araçlarını veya kendi araçlarını açık artırmaya çıkarabilir.
  const eligible = useMemo(
    () => vehicles.filter((vehicle) => vehicle.currentOwner.type === 'system' || vehicle.currentOwner.id === player.id),
    [player.id, vehicles],
  );

  const [selectedId, setSelectedId] = useState('');
  const selected = eligible.find((vehicle) => vehicle.id === selectedId);
  const [startingPrice, setStartingPrice] = useState('');
  const [increment, setIncrement] = useState('');
  const [durationMs, setDurationMs] = useState(DURATIONS[2].ms);
  const [busy, setBusy] = useState(false);

  const pick = (id: string) => {
    const vehicle = eligible.find((item) => item.id === id);
    if (!vehicle) return;
    setSelectedId(id);
    const base = vehicle.marketValue || vehicle.lastSalePrice || 100_000;
    setStartingPrice(String(Math.round(base * 0.85)));
    setIncrement(String(Math.max(1000, Math.round((base * 0.85) / 100 / 1000) * 1000)));
  };

  const startingNum = Number(startingPrice);
  const incrementNum = Number(increment);
  const valid = Boolean(selected && startingNum > 0 && incrementNum > 0);

  const submit = async () => {
    if (!selected || !valid) return;
    setBusy(true);
    try {
      const now = Date.now();
      const gameId = await createAuction({
        vehicleGameId: selected.id,
        startingPrice: startingNum,
        minimumIncrement: incrementNum,
        startsAt: now,
        endsAt: now + durationMs,
      });
      Alert.alert('Açık artırma başladı', 'Araç canlı açık artırmaya çıkarıldı.');
      router.replace(`/auction/${gameId}`);
    } catch (error) {
      Alert.alert('Başlatılamadı', error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  };

  if (player.role !== 'admin') {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Açık Artırma Başlat" compact onBack={() => router.back()} />
        <View style={styles.missing}><Text style={styles.missingText}>Bu ekran yalnızca admin hesapları içindir.</Text></View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="Açık Artırma Başlat" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {eligible.length === 0 ? (
          <View style={styles.empty}><AppIcon name="car" size={30} color={colors.muted} /><Text style={styles.emptyTitle}>Uygun araç yok</Text><Text style={styles.emptyText}>Önce sistem pazarı verisini yükleyin veya araç edinin.</Text></View>
        ) : (
          <>
            <SectionHeader index="1" title="Araç seç" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehicleList}>
              {eligible.map((vehicle) => {
                const isSelected = vehicle.id === selectedId;
                return (
                  <Pressable key={vehicle.id} onPress={() => pick(vehicle.id)} style={[styles.vehicleCard, isSelected && styles.vehicleCardSelected]}>
                    <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} compact />
                    <View style={styles.vehicleCopy}>
                      <Text style={styles.vehicleRarity}>{vehicle.specialName ?? vehicle.rarity.toLocaleUpperCase('tr-TR')}</Text>
                      <Text style={styles.vehicleTitle}>{vehicle.brand} {vehicle.model}</Text>
                      <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.trim}</Text>
                      <Text style={styles.vehicleId}>{vehicle.id}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            <SectionHeader index="2" title="Açık artırma ayarları" />
            <Text style={styles.label}>BAŞLANGIÇ FİYATI</Text>
            <TextInput accessibilityLabel="Başlangıç fiyatı" value={startingPrice} onChangeText={(text) => setStartingPrice(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.preview}>{startingNum ? formatPrice(startingNum) : 'Geçerli fiyat gir'}</Text>

            <Text style={styles.label}>MİNİMUM ARTIŞ</Text>
            <TextInput accessibilityLabel="Minimum artış" value={increment} onChangeText={(text) => setIncrement(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.preview}>{incrementNum ? formatPrice(incrementNum) : 'Her teklifte en az artış'}</Text>

            <Text style={styles.label}>SÜRE</Text>
            <View style={styles.chips}>
              {DURATIONS.map((option) => (
                <Pressable key={option.label} onPress={() => setDurationMs(option.ms)} style={[styles.chip, durationMs === option.ms && styles.chipActive]}>
                  <Text style={[styles.chipText, durationMs === option.ms && styles.chipTextActive]}>{option.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.notice}><AppIcon name="bell" size={18} color={colors.brandBlue} /><Text style={styles.noticeText}>Açık artırma hemen başlar ve süre sonunda otomatik olarak sonuçlanır; kazanan araç ve ödeme otomatik aktarılır.</Text></View>

            <Pressable accessibilityLabel="Açık artırmayı başlat" disabled={!valid || busy} onPress={submit} style={[styles.submit, (!valid || busy) && styles.submitDisabled]}>
              <Text style={styles.submitText}>{busy ? 'Başlatılıyor…' : 'Açık Artırmayı Başlat'}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SectionHeader({ index, title }: { index: string; title: string }) {
  return <View style={styles.sectionHeader}><View style={styles.step}><Text style={styles.stepText}>{index}</Text></View><Text style={styles.sectionTitle}>{title}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.md },
  step: { width: 24, height: 24, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.brandBlue, fontSize: 10, fontWeight: '700' },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginLeft: spacing.sm },
  vehicleList: { gap: spacing.sm, paddingRight: spacing.lg },
  vehicleCard: { width: 132, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleCardSelected: { borderWidth: 2, borderColor: colors.brandBlue },
  vehicleCopy: { padding: spacing.sm },
  vehicleRarity: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', marginBottom: 3, letterSpacing: 0.5 },
  vehicleTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  vehicleId: { color: colors.brandBlue, fontSize: 7, fontWeight: '600', marginTop: 5 },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginTop: spacing.md, marginBottom: 6 },
  input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 14 },
  preview: { minHeight: 14, color: colors.brandBlue, fontSize: 9, fontWeight: '600', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 38, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  chipTextActive: { color: colors.brandBlue, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  submit: { height: 50, marginTop: spacing.lg, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, marginTop: spacing.sm, textAlign: 'center' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  missingText: { color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
