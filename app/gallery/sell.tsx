import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useGalleryDealMutations, usePublicProfile } from '@/hooks/api';
import { useMyVehiclesPaged } from '@/hooks/useMarketData';

const commissionCapForLevel = (level: number) => (level >= 25 ? 6 : level >= 15 ? 8 : 10);

export default function GallerySellScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ galleryId?: string; vehicleId?: string; buyRequestId?: string; maxPrice?: string }>();
  const galleryId = params.galleryId;
  const buyRequestId = params.buyRequestId;
  const gallery = usePublicProfile(galleryId);
  const { items: myVehicles, canLoadMore, loadMore } = useMyVehiclesPaged(undefined, 40);
  const { requestToGallery: request } = useGalleryDealMutations();

  const [vehicleId, setVehicleId] = useState<string | undefined>(params.vehicleId);
  const [mode, setMode] = useState<'outright' | 'consignment'>(buyRequestId ? 'outright' : 'outright');
  const [price, setPrice] = useState('');
  const [commission, setCommission] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cap = commissionCapForLevel(gallery?.level ?? 1);
  const maxPrice = params.maxPrice ? Number(params.maxPrice) : undefined;
  const selectedVehicle = useMemo(() => myVehicles.find((v) => v.id === vehicleId), [myVehicles, vehicleId]);

  if (!galleryId) {
    return <View style={styles.screen}><MarketHeader title="Galeriye Sat" compact onBack={() => router.back()} /><View style={styles.center}><Text style={styles.muted}>Galeri seçilmedi.</Text></View></View>;
  }

  const submit = async () => {
    setError(null);
    if (!vehicleId) { setError('Bir araç seçin.'); return; }
    const p = Number(price);
    if (!p || p <= 0) { setError('Geçerli bir fiyat girin.'); return; }
    if (maxPrice && p > maxPrice) { setError(`Fiyat galerinin bütçesini (${formatPrice(maxPrice)}) aşamaz.`); return; }
    let commissionRate: number | undefined;
    if (mode === 'consignment') {
      const c = Number(commission);
      if (!c || c <= 0 || c > cap) { setError(`Komisyon %1 ile %${cap} arasında olmalıdır.`); return; }
      commissionRate = c / 100;
    }
    setBusy(true);
    try {
      await request({ vehicleGameId: vehicleId, galleryOwnerId: galleryId as any, mode, price: p, commissionRate, buyRequestId: buyRequestId as any });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Teklif gönderilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title={gallery?.gallery?.name ? `${gallery.gallery.name}` : 'Galeriye Sat'} compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          {buyRequestId
            ? 'Bu galerinin alım talebine aracınızla teklif verin. Galeri kabul ederse araç doğrudan galeriye satılır.'
            : 'Aracınızı bu galeriye doğrudan satın veya konsinye verin. Galeri değerlendirip kabul/karşı teklif yapar.'}
        </Text>

        <Text style={styles.label}>ARAÇ SEÇ</Text>
        {myVehicles.length === 0 ? (
          <View style={styles.emptyBox}><Text style={styles.muted}>Satılabilecek aracınız yok.</Text></View>
        ) : (
          myVehicles.map((v) => (
            <Pressable key={v.id} accessibilityLabel={`${v.brand} ${v.model}`} onPress={() => setVehicleId(v.id)} style={[styles.vehicleCard, vehicleId === v.id && styles.vehicleCardActive]}>
              <View style={styles.vehMark}><Text style={styles.vehMarkText}>{v.brand.slice(0, 2).toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.vehTitle}>{v.brand} {v.model} {v.trim}</Text>
                <Text style={styles.vehMeta}>{v.year} · {v.id}</Text>
              </View>
              {vehicleId === v.id ? <AppIcon name="verified" size={18} color={colors.brandBlue} /> : null}
            </Pressable>
          ))
        )}
        {canLoadMore ? <Pressable accessibilityLabel="Daha fazla araç yükle" onPress={() => loadMore(40)} style={styles.vehicleCard}><Text style={styles.vehTitle}>Daha Fazla Araç Yükle</Text></Pressable> : null}

        {!buyRequestId ? (
          <>
            <Text style={styles.label}>ANLAŞMA TÜRÜ</Text>
            <View style={styles.modeRow}>
              <Pressable accessibilityLabel="Doğrudan satış" onPress={() => setMode('outright')} style={[styles.modeBtn, mode === 'outright' && styles.modeBtnActive]}>
                <Text style={[styles.modeTitle, mode === 'outright' && styles.modeTitleActive]}>Doğrudan Sat</Text>
                <Text style={styles.modeSub}>Galeri satın alır, para hemen sana</Text>
              </Pressable>
              <Pressable accessibilityLabel="Konsinye" onPress={() => setMode('consignment')} style={[styles.modeBtn, mode === 'consignment' && styles.modeBtnActive]}>
                <Text style={[styles.modeTitle, mode === 'consignment' && styles.modeTitleActive]}>Konsinye Ver</Text>
                <Text style={styles.modeSub}>Galeri senin adına satar, komisyon alır</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        <Text style={styles.label}>{mode === 'outright' ? 'İSTEDİĞİN FİYAT' : 'ÖNERİLEN LİSTE FİYATI'}</Text>
        <TextInput accessibilityLabel="Fiyat" value={price} onChangeText={(t) => setPrice(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.subtle} style={styles.input} />
        <Text style={styles.preview}>{price ? formatPrice(Number(price)) : ' '}{maxPrice ? ` · Bütçe: ${formatPrice(maxPrice)}` : ''}</Text>

        {mode === 'consignment' ? (
          <>
            <Text style={styles.label}>KOMİSYON (%) · en fazla %{cap}</Text>
            <TextInput accessibilityLabel="Komisyon yüzdesi" value={commission} onChangeText={(t) => setCommission(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder={`${cap}`} placeholderTextColor={colors.subtle} style={styles.input} />
            <Text style={styles.preview}>{commission && price ? `Satışta galeriye ~${formatPrice(Math.round(Number(price) * Number(commission) / 100))} komisyon` : ' '}</Text>
          </>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable accessibilityLabel="Teklifi gönder" disabled={busy} onPress={submit} style={[styles.submit, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.submitText}>{selectedVehicle ? 'Teklifi Gönder' : 'Araç Seç ve Gönder'}</Text>}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.muted, fontSize: 10 },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.lg },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.lg, marginBottom: spacing.sm },
  emptyBox: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleCardActive: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  vehMark: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9' },
  vehMarkText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  vehTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  vehMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  modeRow: { flexDirection: 'row', gap: spacing.sm },
  modeBtn: { flex: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  modeBtnActive: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  modeTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  modeTitleActive: { color: colors.brandBlue },
  modeSub: { color: colors.muted, fontSize: 8, marginTop: 4, lineHeight: 12 },
  input: { height: 50, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 18, fontWeight: '800' },
  preview: { minHeight: 14, color: colors.brandBlue, fontSize: 10, fontWeight: '700', marginTop: 5 },
  error: { color: colors.danger, fontSize: 10, marginTop: spacing.md },
  submit: { height: 52, marginTop: spacing.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  submitText: { color: colors.surface, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
});
