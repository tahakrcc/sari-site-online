import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useVehicleById } from '@/hooks/useMarketData';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';

export default function QuickSellScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const vehicle = useVehicleById(id);
  const [quoteTime] = useState(() => Date.now());
  const quote = useQuery(api.quickSell.quote, id ? { vehicleGameId: id, now: quoteTime } : 'skip');
  const accept = useMutation(api.quickSell.accept);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ price: number; listingGameId: string } | null>(null);

  const sell = () => {
    if (!id || !quote || quote.blockedReason || busy) return;
    Alert.alert('Hızlı satış onayı',
      `${vehicle?.brand ?? 'Aracın'} ${vehicle?.model ?? ''} için ${formatPrice(quote.amount)} hesabına geçecek. Bu işlem geri alınamaz.`,
      [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Hızlı Sat', onPress: async () => {
        setBusy(true);
        try {
          setResult(await accept({ vehicleGameId: id, expectedAmount: quote.amount, expectedMarketValue: quote.marketValue }));
        } catch (error) {
          Alert.alert('Satış tamamlanamadı', errorMessage(error, 'Teklifi yeniden kontrol edip tekrar dene.'));
        } finally {
          setBusy(false);
        }
      } }]);
  };

  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Hızlı Sat" compact onBack={() => result ? router.dismissTo('/inventory') : router.back()} />
    <ScrollView contentContainerStyle={styles.content}>
      {result ? <>
        <View style={styles.successIcon}><AppIcon name="verified" size={32} color={colors.success} /></View>
        <Text style={styles.title}>Satış tamamlandı</Text>
        <Text style={styles.description}>{formatPrice(result.price)} hesabına aktarıldı. Aracın aynı kimlikle Sistem Pazarı'nda satışa çıktı.</Text>
        <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace(`/listing/${result.listingGameId}`)}><Text style={styles.primaryText}>SİSTEM İLANINI GÖR</Text></Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => router.dismissTo('/inventory')}><Text style={styles.secondaryText}>GARAJIMA DÖN</Text></Pressable>
      </> : quote === undefined ? <ActivityIndicator color={colors.brandBlue} style={styles.loading} /> : !quote ? <>
        <Text style={styles.title}>Araç bulunamadı</Text><Text style={styles.description}>Bu araç artık garajında görünmüyor.</Text>
      </> : <>
        {vehicle && <View style={styles.vehicleCard}>
          <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel ?? 'Araç'} style={styles.photo} />
          <View style={styles.vehicleCopy}><Text style={styles.vehicleTitle}>{vehicle.brand} {vehicle.model}</Text><Text style={styles.vehicleMeta}>{vehicle.trim} · {vehicle.year} · {new Intl.NumberFormat('tr-TR').format(vehicle.mileage)} km</Text></View>
        </View>}
        <Text style={styles.eyebrow}>ANINDA SİSTEM SATIŞI</Text>
        <Text style={styles.title}>Beklemeden sat</Text>
        <Text style={styles.description}>Teklifi kabul ettiğinde oyun parası hemen hesabına geçer. Araç, kendi geçmişiyle Sistem Pazarı'nda yeniden listelenir.</Text>
        <View style={styles.priceCard}>
          <View style={styles.priceRow}><Text style={styles.priceLabel}>Genel piyasa değeri</Text><Text style={styles.marketPrice}>{formatPrice(quote.marketValue)}</Text></View>
          <View style={styles.divider} />
          <View style={styles.priceRow}><Text style={styles.priceLabel}>Hemen alacağın</Text><Text style={styles.offerPrice}>{formatPrice(quote.amount)}</Text></View>
          <Text style={styles.priceNote}>Sistem aracı {formatPrice(quote.marketValue)} fiyatla ilana çıkarır. Hızlı satış geri alınamaz.</Text>
        </View>
        {quote.blockedReason && <View style={styles.warning}><AppIcon name="lock" size={17} color={colors.danger} /><Text style={styles.warningText}>{quote.blockedReason}</Text></View>}
        <Pressable accessibilityRole="button" disabled={Boolean(quote.blockedReason) || busy} style={[styles.primaryButton, (quote.blockedReason || busy) && styles.disabled]} onPress={sell}>
          <Text style={styles.primaryText}>{busy ? 'SATIŞ YAPILIYOR…' : 'TEKLİFİ KABUL ET'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => router.back()}><Text style={styles.secondaryText}>VAZGEÇ</Text></Pressable>
      </>}
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  loading: { marginTop: spacing.xxxl },
  vehicleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xl },
  photo: { width: 92, height: 70, borderRadius: radius.sm },
  vehicleCopy: { flex: 1 },
  vehicleTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  vehicleMeta: { color: colors.muted, fontSize: 10, marginTop: 5 },
  eyebrow: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '900', marginTop: spacing.sm },
  description: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: spacing.md },
  priceCard: { marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  priceLabel: { color: colors.muted, fontSize: 12, flex: 1 },
  marketPrice: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  offerPrice: { color: colors.brandBlue, fontSize: 19, fontWeight: '900' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.lg },
  priceNote: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: spacing.lg },
  warning: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.sm, backgroundColor: '#FFF5F5' },
  warningText: { flex: 1, color: colors.danger, fontSize: 12, lineHeight: 18 },
  primaryButton: { height: 52, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xl, borderRadius: radius.sm, backgroundColor: colors.brandBlue },
  primaryText: { color: colors.surface, fontSize: 13, fontWeight: '900' },
  secondaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  secondaryText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  successIcon: { alignSelf: 'center', marginTop: spacing.xxxl },
});
