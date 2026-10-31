import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/convex/_generated/api';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, controlSize, radius, spacing, typography } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { errorMessage } from '@/lib/errors';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useSafeRouter } from '@/lib/navigation';
import { BodyConditionMap } from '@/types/market';

export default function ScrapVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const scrapInfo = useQuery(api.vehicles.getVehicleScrapInfo, id ? { vehicleGameId: id } : 'skip');
  const requestOffer = useMutation(api.vehicles.requestScrapOffer);
  const scrapVehicle = useMutation(api.vehicles.scrapVehicle);
  const [busy, setBusy] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const handleRequestOffer = async () => {
    if (!id || busy) return;
    setBusy(true);
    setIsRevealing(true);
    try {
      await requestOffer({ vehicleGameId: id });
    } catch (error) {
      Alert.alert('Teklif Alınamadı', errorMessage(error, 'Hurdacı teklifi şu anda alınamadı. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
      setIsRevealing(false);
    }
  };

  const handleSell = async () => {
    if (!id || busy) return;
    setBusy(true);
    try {
      await scrapVehicle({ vehicleGameId: id });
      router.back();
    } catch (error) {
      Alert.alert('Satış Tamamlanamadı', errorMessage(error, 'Araç şu anda satılamadı. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  if (scrapInfo === undefined) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Hurdacı" compact onBack={() => router.back()} />
        <ScreenState kind="loading" title="Araç bilgileri hazırlanıyor" description="Hurda değeri ve hasar kaydı kontrol ediliyor." />
      </View>
    );
  }

  if (scrapInfo === null) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Hurdacı" compact onBack={() => router.back()} />
        <ScreenState
          kind="error"
          title="Araç hurda satışına uygun değil"
          description="Araç bulunamadı, sana ait değil veya gerekli hasar koşullarını karşılamıyor."
          actionLabel="Geri Dön"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const {
    vehicle,
    bodyParts,
    damageRecord,
    scrapOffer,
    baseScrapPrice,
    damageClass,
    repairSuccessChance,
    partsOnly,
  } = scrapInfo;
  const salePrice = partsOnly ? baseScrapPrice : (scrapOffer ?? baseScrapPrice);
  const saleLabel = partsOnly ? 'Parçalık Olarak Sat' : scrapOffer ? 'Teklifi Kabul Et' : 'Hemen Sat';

  const confirmSell = () => {
    Alert.alert(
      'Hurda satışını onayla',
      `${vehicle.brand} ${vehicle.model} için ${formatPrice(salePrice)} alacaksın. Bu işlem geri alınamaz ve araç garajından kalıcı olarak çıkarılır.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Satışı Onayla', style: 'destructive', onPress: () => void handleSell() },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Hurdacı" compact onBack={() => router.back()} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 196 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.vehicleCard}>
          <View style={styles.photoWrapper}>
            <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} resizeMode="contain" style={styles.vehiclePhoto} />
          </View>
          <View style={styles.vehicleCopy}>
            <Text numberOfLines={2} style={styles.vehicleName}>{vehicle.brand} {vehicle.model}</Text>
            <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.mileage.toLocaleString('tr-TR')} km</Text>
            <View style={styles.damagePill}>
              <AppIcon name="warning" size={14} color={colors.danger} />
              <Text style={styles.damagePillText}>{damageClass === 'total_loss' ? 'PERT' : 'AĞIR HASARLI'}</Text>
            </View>
          </View>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.kicker}>ARAÇ DURUMU</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Hasar kaydı</Text>
            <Text style={styles.summaryValue}>{scrapInfo.damageRecordKnown === false ? 'Bilinmiyor' : damageRecord > 0 ? formatPrice(damageRecord) : 'Kayıt yok'}</Text>
          </View>
          {damageClass === 'total_loss' ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Tahmini tamir şansı</Text>
              <Text style={styles.summaryValue}>%{repairSuccessChance}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: detailsOpen }}
            onPress={() => setDetailsOpen((current) => !current)}
            style={({ pressed }) => [styles.detailsToggle, pressed && styles.pressed]}
          >
            <Text style={styles.detailsToggleText}>{detailsOpen ? 'Kondisyon Şemasını Gizle' : 'Kondisyon Şemasını Gör'}</Text>
            <AppIcon name={detailsOpen ? 'up' : 'down'} size={17} color={colors.brandBlue} />
          </Pressable>
          {detailsOpen ? (
            <View style={styles.conditionMap}>
              <BodyConditionSelector value={bodyParts as BodyConditionMap} category={vehicle.category} readonly />
            </View>
          ) : null}
        </View>

        <View style={styles.dealerCard}>
          <View style={styles.dealerHeading}>
            <View style={styles.dealerAvatar}><AppIcon name="profile" size={22} color={colors.surface} /></View>
            <View style={styles.dealerCopy}>
              <Text style={styles.kicker}>HURDACI TEKLİFİ</Text>
              <Text style={styles.dealerTitle}>Rüstem Usta</Text>
            </View>
          </View>
          <Text style={styles.dealerText}>
            {partsOnly
              ? 'Araç güvenli şekilde onarılamadığı için yalnızca parça bedeli üzerinden satın alınabilir.'
              : scrapOffer
                ? 'Detaylı inceleme tamamlandı. Aşağıdaki teklif bu araç için geçerli son hurda bedelidir.'
                : 'Aracı hızlı satış bedeliyle hemen satabilir veya hurdacıdan değişken bir teklif isteyebilirsin.'}
          </Text>
          {!partsOnly && !scrapOffer ? (
            <View style={styles.infoBox}>
              <AppIcon name="info" size={16} color={colors.info} />
              <Text style={styles.infoText}>Teklif isteğinde fiyat piyasa değerine göre yeniden hesaplanır ve satıştan önce yine onayın alınır.</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.actionDock, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <View style={styles.dockPriceRow}>
          <View>
            <Text style={styles.dockLabel}>{partsOnly ? 'PARÇA BEDELİ' : scrapOffer ? 'HURDACI TEKLİFİ' : 'HIZLI SATIŞ'}</Text>
            <Text selectable style={styles.dockPrice}>{formatPrice(salePrice)}</Text>
          </View>
          <Text style={styles.dockHint}>{partsOnly ? 'Kalıcı satış' : scrapOffer ? 'Son teklif' : 'Anında ödeme'}</Text>
        </View>

        {!partsOnly && !scrapOffer ? (
          <View style={styles.dockActions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={confirmSell}
              style={({ pressed }) => [styles.secondaryButton, busy && styles.disabled, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>HEMEN SAT</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRequestOffer()}
              style={({ pressed }) => [styles.primaryButton, busy && styles.disabled, pressed && styles.pressed]}
            >
              {isRevealing ? <ActivityIndicator size="small" color={colors.surface} /> : <Text style={styles.primaryButtonText}>TEKLİF İSTE</Text>}
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={confirmSell}
            style={({ pressed }) => [styles.fullButton, busy && styles.disabled, pressed && styles.pressed]}
          >
            {busy ? <ActivityIndicator size="small" color={colors.surface} /> : <Text style={styles.primaryButtonText}>{saleLabel.toLocaleUpperCase('tr-TR')}</Text>}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  vehicleCard: { flexDirection: 'row', padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  photoWrapper: { width: 116, height: 92, overflow: 'hidden', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#E7EAEC' },
  vehiclePhoto: { width: '100%', height: '100%' },
  vehicleCopy: { flex: 1, justifyContent: 'center', marginLeft: spacing.md },
  vehicleName: { color: colors.ink, fontSize: typography.section, fontWeight: '900' },
  vehicleMeta: { marginTop: spacing.xs, color: colors.muted, fontSize: typography.meta },
  damagePill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing.sm, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: '#FDECEC' },
  damagePillText: { color: colors.danger, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  summaryCard: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  kicker: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  summaryRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border },
  summaryLabel: { color: colors.muted, fontSize: typography.caption },
  summaryValue: { color: colors.ink, fontSize: typography.body, fontWeight: '800' },
  detailsToggle: { minHeight: controlSize.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  detailsToggleText: { color: colors.brandBlue, fontSize: typography.body, fontWeight: '800' },
  conditionMap: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  dealerCard: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  dealerHeading: { flexDirection: 'row', alignItems: 'center' },
  dealerAvatar: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: '#475569' },
  dealerCopy: { marginLeft: spacing.md },
  dealerTitle: { marginTop: 3, color: colors.ink, fontSize: typography.section, fontWeight: '900' },
  dealerText: { marginTop: spacing.md, color: colors.text, fontSize: typography.body, lineHeight: 21 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.infoSoft },
  infoText: { flex: 1, color: colors.info, fontSize: typography.caption, lineHeight: 17 },
  actionDock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: spacing.md, paddingHorizontal: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  dockPriceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  dockLabel: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  dockPrice: { marginTop: 2, color: colors.brandBlue, fontSize: 23, fontWeight: '900' },
  dockHint: { color: colors.muted, fontSize: typography.caption, fontWeight: '700' },
  dockActions: { flexDirection: 'row', gap: spacing.sm },
  primaryButton: { minHeight: controlSize.button, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.brandBlue },
  fullButton: { minHeight: controlSize.button, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.brandBlue },
  primaryButtonText: { color: colors.surface, fontSize: typography.bodyStrong, fontWeight: '900' },
  secondaryButton: { minHeight: controlSize.button, flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, borderRadius: radius.md, backgroundColor: colors.surface },
  secondaryButtonText: { color: colors.brandBlue, fontSize: typography.bodyStrong, fontWeight: '900' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.72 },
});
