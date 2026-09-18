import { useSafeRouter } from '@/lib/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation } from 'convex/react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/convex/_generated/api';
import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { WebViewVehicleViewer } from '@/components/3d/WebViewVehicleViewer';
import { BodyConditionSelector, bodyStatusMeta } from '@/components/vehicle/BodyConditionSelector';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, controlSize, radius, spacing, typography } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { vehicleModelSlug } from '@/data/catalog';
import { useMyVehicleDeclarationDefaults, useVehicleById } from '@/hooks/useMarketData';
import { useModelUrl } from '@/hooks/useVehicleModel';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { usePlayerStore } from '@/store/player';
import { BodyConditionMap, BodyPartId, BodyPartStatus } from '@/types/market';
import { errorMessage } from '@/lib/errors';

type RepairStage = 'ready' | 'processing' | 'repairing' | 'complete' | 'failed';
type RepairOutcome = { part: string; status: 'local_paint' | 'painted' | 'replaced' };
type RepairResult = {
  status: 'success';
  cost: number;
  outcomes: RepairOutcome[];
  totals: { localPainted: number; painted: number; replaced: number };
  successChance: number;
};
type FailedRepairResult = { status: 'failed'; cost: number; successChance: number };

const partLabels: Record<string, string> = {
  front_bumper: 'Ön tampon',
  hood: 'Kaput',
  roof: 'Tavan',
  trunk: 'Bagaj',
  rear_bumper: 'Arka tampon',
  left_front_fender: 'Sol ön çamurluk',
  right_front_fender: 'Sağ ön çamurluk',
  left_front_door: 'Sol ön kapı',
  right_front_door: 'Sağ ön kapı',
  left_rear_door: 'Sol arka kapı',
  right_rear_door: 'Sağ arka kapı',
  left_rear_fender: 'Sol arka çamurluk',
  right_rear_fender: 'Sağ arka çamurluk',
};

export default function VehicleRepairScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const vehicle = useVehicleById(id);
  const model3dSlug = vehicle?.model3d ?? vehicleModelSlug(vehicle?.brand, vehicle?.model);
  const nativeModelUrl = useModelUrl(Platform.OS === 'web' ? undefined : model3dSlug);
  const player = usePlayerStore((state) => state.player);
  const isOwner = Boolean(vehicle && vehicle.currentOwner.type === 'player' && vehicle.currentOwner.id === player.id);
  const declaration = useMyVehicleDeclarationDefaults(isOwner && vehicle ? vehicle.id : undefined);
  const repairVehicle = useMutation(api.vehicles.repairVehicle);

  const [stage, setStage] = useState<RepairStage>('ready');
  const [displayMap, setDisplayMap] = useState<BodyConditionMap | null>(null);
  const [result, setResult] = useState<RepairResult | FailedRepairResult | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const timerIds = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const progress = useSharedValue(0);
  const toolPulse = useSharedValue(1);
  const resultReveal = useSharedValue(0);

  useEffect(() => {
    if (stage === 'ready' && declaration?.bodyParts) {
      setDisplayMap({ ...declaration.bodyParts });
    }
  }, [declaration, stage]);

  useEffect(() => () => {
    timerIds.current.forEach(clearTimeout);
    timerIds.current = [];
  }, []);

  useEffect(() => {
    if (stage === 'repairing') {
      toolPulse.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 260, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: 260, easing: Easing.in(Easing.quad) }),
        ),
        -1,
        true,
      );
    } else {
      toolPulse.value = withTiming(1, { duration: 180 });
    }
  }, [stage, toolPulse]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(100, progress.value * 100))}%` as `${number}%`,
  }));
  const toolStyle = useAnimatedStyle(() => ({ transform: [{ scale: toolPulse.value }] }));
  const resultStyle = useAnimatedStyle(() => ({
    opacity: resultReveal.value,
    transform: [{ translateY: (1 - resultReveal.value) * 16 }],
  }));

  const damagedParts = useMemo(
    () => Object.entries(declaration?.bodyParts ?? {}).filter(([, status]) => status === 'damaged'),
    [declaration],
  );
  const activeOutcome = result?.status === 'success' ? result.outcomes[activeIndex] : undefined;
  const heroHeight = Math.max(250, Math.min(360, height * (width > height ? 0.58 : 0.34)));

  const completeAnimation = (repairResult: RepairResult) => {
    timerIds.current.forEach(clearTimeout);
    timerIds.current = [];
    setDisplayMap((current) => {
      if (!current) return current;
      const next = { ...current };
      repairResult.outcomes.forEach((outcome) => {
        next[outcome.part as BodyPartId] = outcome.status;
      });
      return next;
    });
    setActiveIndex(repairResult.outcomes.length - 1);
    progress.value = withTiming(1, { duration: reduceMotion ? 0 : 180 });
    setStage('complete');
    resultReveal.value = withTiming(1, { duration: reduceMotion ? 0 : 320, easing: Easing.out(Easing.cubic) });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const playRepairAnimation = (repairResult: RepairResult) => {
    setStage('repairing');
    setActiveIndex(-1);
    progress.value = 0;
    resultReveal.value = 0;
    if (reduceMotion || repairResult.outcomes.length === 0) {
      completeAnimation(repairResult);
      return;
    }

    const duration = Math.min(5200, Math.max(2800, repairResult.outcomes.length * 420 + 900));
    progress.value = withTiming(1, { duration, easing: Easing.inOut(Easing.cubic) });
    repairResult.outcomes.forEach((outcome, index) => {
      const delay = Math.round(((index + 1) / (repairResult.outcomes.length + 1)) * duration);
      timerIds.current.push(setTimeout(() => {
        setActiveIndex(index);
        setDisplayMap((current) => current ? { ...current, [outcome.part]: outcome.status } : current);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }, delay));
    });
    timerIds.current.push(setTimeout(() => completeAnimation(repairResult), duration + 180));
  };

  const startRepair = async () => {
    if (!vehicle || stage !== 'ready') return;
    setStage('processing');
    try {
      const repairResult = await repairVehicle({ vehicleGameId: vehicle.id }) as RepairResult | FailedRepairResult;
      setResult(repairResult);
      if (repairResult.status === 'failed') {
        setStage('failed');
        resultReveal.value = withTiming(1, { duration: reduceMotion ? 0 : 320 });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else {
        playRepairAnimation(repairResult);
      }
    } catch (error) {
      setStage('ready');
      Alert.alert('Tamir Başlatılamadı', errorMessage(error, 'Tamir şu anda başlatılamadı. Lütfen tekrar dene.'));
    }
  };

  const confirmRepair = () => {
    if (!declaration || !vehicle || stage !== 'ready') return;
    const riskText = declaration.damageClass === 'total_loss'
      ? ` Pert araçta başarı ihtimali %${declaration.repairSuccessChance}; başarısız olursa teşhis ve işçilik bedeli tahsil edilir.`
      : '';
    Alert.alert(
      'Tamiri başlat',
      `${vehicle.brand} ${vehicle.model} için ${formatPrice(declaration.repairCost)} tamir ücreti uygulanacak.${riskText}`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Tamiri Onayla', onPress: () => void startRepair() },
      ],
    );
  };

  if (!vehicle || !isOwner) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Tamir Merkezi" compact onBack={() => router.back()} />
        <View style={styles.centerState}>
          <AppIcon name="warning" size={34} color={colors.danger} />
          <Text style={styles.stateTitle}>Araç bulunamadı</Text>
          <Text style={styles.stateText}>Yalnızca sahibi olduğunuz araçları tamir edebilirsiniz.</Text>
        </View>
      </View>
    );
  }

  if (!declaration || !displayMap) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Tamir Merkezi" compact onBack={() => router.back()} />
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.stateText}>Araç durumu hazırlanıyor…</Text>
        </View>
      </View>
    );
  }

  const noDamage = damagedParts.length === 0 && stage === 'ready';

  return (
    <View style={styles.screen}>
      <MarketHeader
        title="Tamir Merkezi"
        compact
        onBack={() => stage === 'processing' ? undefined : router.back()}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 172 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { height: heroHeight }]}>
          {Platform.OS === 'web' ? (
            <VehicleCanvas
              brand={vehicle.brand}
              model={vehicle.model}
              model3dSlug={vehicle.model3d}
              category={vehicle.category}
              studioScene="repair"
              cameraPosition={[-6.5, 3.3, 8.5]}
              autoRotate={stage !== 'processing'}
              controls={stage === 'ready' || stage === 'complete'}
              quality="medium"
            />
          ) : (
            <WebViewVehicleViewer glbUrl={nativeModelUrl} backgroundColor="#11161B" />
          )}
          <View style={styles.heroTop} pointerEvents="none">
            <View style={styles.serviceBadge}>
              <AppIcon name="settings" size={15} color={colors.primary} />
              <Text style={styles.serviceBadgeText}>PROFESYONEL SERVİS</Text>
            </View>
            <Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model} {vehicle.trim}</Text>
          </View>
          {stage === 'repairing' ? (
            <View style={styles.repairOverlay} pointerEvents="none">
              <Animated.View style={[styles.toolOrb, toolStyle]}>
                <AppIcon name="settings" size={28} color="#11161B" />
              </Animated.View>
              <Text style={styles.repairOverlayTitle}>
                {activeOutcome ? `${partLabels[activeOutcome.part] ?? activeOutcome.part} işleniyor` : 'Araç servise alındı'}
              </Text>
              <Text style={styles.repairOverlayMeta}>
                {activeOutcome ? bodyStatusMeta[activeOutcome.status].label : 'Hasar taraması yapılıyor'}
              </Text>
            </View>
          ) : null}
          {stage === 'processing' ? (
            <View style={styles.repairOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.repairOverlayTitle}>Tamir kaydı oluşturuluyor</Text>
              <Text style={styles.repairOverlayMeta}>Ödeme ve araç sahipliği doğrulanıyor</Text>
            </View>
          ) : null}
        </View>

        {(stage === 'repairing' || stage === 'processing') && (
          <View style={styles.progressCard}>
            <View style={styles.progressHeader}>
              <View>
                <Text style={styles.progressKicker}>SERVİS İŞLEMİ</Text>
                <Text style={styles.progressTitle}>{stage === 'processing' ? 'Hazırlanıyor' : 'Parçalar onarılıyor'}</Text>
              </View>
              {stage === 'repairing' && result?.status === 'success' ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Tamir animasyonunu atla" onPress={() => completeAnimation(result)} style={({ pressed }) => [styles.skipButton, pressed && styles.pressed]}>
                  <Text style={styles.skipText}>Atla</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressFill, progressStyle]} />
            </View>
            <Text style={styles.progressDescription}>İşlem tamamlanana kadar bu ekranı açık tutmanız gerekmez.</Text>
          </View>
        )}

        <View style={styles.conditionCard}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionKicker}>{stage === 'complete' ? 'TAMİR SONUCU' : 'KAPORTA DURUMU'}</Text>
              <Text style={styles.sectionTitle}>{stage === 'complete' || noDamage ? 'Araç kullanıma hazır' : `${damagedParts.length} hasarlı parça`}</Text>
            </View>
            <View style={[styles.statusPill, (stage === 'complete' || noDamage) && styles.statusPillComplete]}>
              <Text style={[styles.statusPillText, (stage === 'complete' || noDamage) && styles.statusPillTextComplete]}>{stage === 'complete' ? 'TAMAMLANDI' : noDamage ? 'AKTİF HASAR YOK' : 'HASARLI'}</Text>
            </View>
          </View>
          <BodyConditionSelector value={displayMap} category={vehicle.category} readonly />
        </View>

        {stage === 'complete' && result?.status === 'success' ? (
          <Animated.View style={[styles.resultCard, resultStyle]}>
            <View style={styles.resultHeading}>
              <View style={styles.successIcon}><AppIcon name="verified" size={25} color={colors.success} /></View>
              <View style={styles.resultCopy}>
                <Text style={styles.resultTitle}>Tamir başarıyla tamamlandı</Text>
                <Text style={styles.resultText}>{formatPrice(result.cost)} bakiyenizden tahsil edildi.</Text>
              </View>
            </View>
            <View style={styles.resultStats}>
              <ResultStat label="Lokal boyalı" value={result.totals.localPainted} color={bodyStatusMeta.local_paint.color} />
              <ResultStat label="Boyalı" value={result.totals.painted} color={bodyStatusMeta.painted.color} />
              <ResultStat label="Değişen" value={result.totals.replaced} color={bodyStatusMeta.replaced.color} />
            </View>
          </Animated.View>
        ) : null}

        {stage === 'failed' && result?.status === 'failed' ? (
          <Animated.View style={[styles.failureCard, resultStyle]}>
            <View style={styles.resultHeading}>
              <View style={styles.failureIcon}><AppIcon name="warning" size={25} color={colors.danger} /></View>
              <View style={styles.resultCopy}>
                <Text style={styles.resultTitle}>Araç güvenli şekilde tamir edilemedi</Text>
                <Text style={styles.failureText}>Pert araç incelemesi başarısız oldu. {formatPrice(result.cost)} teşhis ve işçilik bedeli tahsil edildi; aynı hasar için tekrar denenemez.</Text>
              </View>
            </View>
          </Animated.View>
        ) : null}

        {stage === 'ready' ? (
          <View style={styles.checkoutCard}>
            <Text style={styles.checkoutLabel}>{declaration.repairAttemptFailed ? 'SERVİS SONUCU' : 'TAMİR KOŞULLARI'}</Text>
            <Text style={styles.checkoutNote}>{declaration.repairAttemptFailed
              ? 'Servis bu aracın güvenli şekilde onarılamayacağını belirledi. Araç artık yeniden tamir edilemez veya ilana çıkarılamaz; yalnızca parça bedeliyle hurdalığa satılabilir.'
              : 'Sonuçlar parçaların gerçek hasar puanına göre otomatik olarak lokal boyalı, boyalı veya değişen şeklinde kaydedilir.'}</Text>
            {declaration.damageClass === 'total_loss' && !declaration.repairAttemptFailed ? (
              <View style={styles.chanceBox}>
                <AppIcon name="warning" size={16} color={colors.primary} />
                <Text style={styles.chanceText}>Pert araç tamir başarı ihtimali: %{declaration.repairSuccessChance}. Başarısız olursa ücretin %10’u teşhis ve işçilik olarak alınır.</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.actionDock, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        {stage === 'ready' ? (
          <>
            <View style={styles.dockSummary}>
              <View>
                <Text style={styles.dockLabel}>{declaration.repairAttemptFailed ? 'ARAÇ DURUMU' : 'TOPLAM TAMİR ÜCRETİ'}</Text>
                <Text selectable style={styles.dockPrice}>{declaration.repairAttemptFailed ? 'TAMİR EDİLEMEZ' : formatPrice(declaration.repairCost)}</Text>
              </View>
              {!declaration.repairAttemptFailed ? (
                <View style={styles.dockBalance}>
                  <Text style={styles.dockLabel}>BAKİYE</Text>
                  <Text style={styles.dockBalanceValue}>{formatPrice(player.balance)}</Text>
                </View>
              ) : null}
            </View>
            {declaration.repairAttemptFailed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Aracı parçalık olarak hurdacıya sat"
                onPress={() => router.push(`/vehicle/scrap/${vehicle.id}`)}
                style={({ pressed }) => [styles.dockPrimaryButton, pressed && styles.pressed]}
              >
                <AppIcon name="warning" size={20} color="#11161B" />
                <Text style={styles.primaryButtonText}>PARÇALIK OLARAK SAT</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Araç tamirini başlat"
                disabled={noDamage}
                onPress={confirmRepair}
                style={({ pressed }) => [styles.dockPrimaryButton, noDamage && styles.disabled, pressed && !noDamage && styles.pressed]}
              >
                <AppIcon name={noDamage ? 'verified' : 'settings'} size={20} color="#11161B" />
                <Text style={styles.primaryButtonText}>{noDamage ? 'AKTİF HASAR YOK' : 'TAMİRİ BAŞLAT'}</Text>
              </Pressable>
            )}
          </>
        ) : stage === 'complete' ? (
          <View style={styles.dockActions}>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/inventory')} style={({ pressed }) => [styles.dockSecondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>GARAJA DÖN</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.replace(`/vehicle/${vehicle.id}`)} style={({ pressed }) => [styles.dockPrimaryButton, styles.flexButton, pressed && styles.pressed]}>
              <AppIcon name="car" size={20} color="#11161B" />
              <Text style={styles.primaryButtonText}>ARACI GÖR</Text>
            </Pressable>
          </View>
        ) : stage === 'failed' ? (
          <View style={styles.dockActions}>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/inventory')} style={({ pressed }) => [styles.dockSecondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>GARAJA DÖN</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.replace(`/vehicle/scrap/${vehicle.id}`)} style={({ pressed }) => [styles.dockPrimaryButton, styles.flexButton, pressed && styles.pressed]}>
              <Text style={styles.primaryButtonText}>HURDACIYA GİT</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.processingDock}>
            <ActivityIndicator color={colors.primary} />
            <View style={styles.processingCopy}>
              <Text style={styles.processingTitle}>{stage === 'processing' ? 'Tamir hazırlanıyor' : 'Araç tamir ediliyor'}</Text>
              <Text style={styles.processingText}>Bu işlem tamamlandığında sonuç otomatik gösterilecek.</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

function ResultStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.resultStat}>
      <View style={[styles.resultDot, { backgroundColor: color }]} />
      <Text style={styles.resultValue}>{value}</Text>
      <Text style={styles.resultLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D1115' },
  content: { paddingBottom: spacing.xxxl, backgroundColor: '#0D1115' },
  hero: { position: 'relative', overflow: 'hidden', backgroundColor: '#11161B', borderBottomWidth: 1, borderBottomColor: '#333A40' },
  heroTop: { position: 'absolute', left: spacing.lg, right: spacing.lg, top: spacing.lg },
  serviceBadge: { alignSelf: 'flex-start', minHeight: 30, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(255,210,28,0.45)', backgroundColor: 'rgba(13,17,21,0.86)', borderRadius: radius.sm },
  serviceBadgeText: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  vehicleName: { marginTop: spacing.sm, color: colors.surface, fontSize: typography.title, fontWeight: '900' },
  repairOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,11,14,0.72)' },
  toolOrb: { width: 66, height: 66, alignItems: 'center', justifyContent: 'center', borderRadius: 33, backgroundColor: colors.primary, borderWidth: 4, borderColor: 'rgba(255,255,255,0.9)' },
  repairOverlayTitle: { marginTop: spacing.md, color: colors.surface, fontSize: typography.section, fontWeight: '900' },
  repairOverlayMeta: { marginTop: 4, color: '#C9D1D7', fontSize: typography.meta, fontWeight: '600' },
  progressCard: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: '#353D44', backgroundColor: '#171D22' },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressKicker: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  progressTitle: { marginTop: 4, color: colors.surface, fontSize: typography.section, fontWeight: '800' },
  skipButton: { minWidth: 54, minHeight: controlSize.touch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: '#59636B' },
  skipText: { color: colors.surface, fontSize: typography.meta, fontWeight: '800' },
  progressTrack: { height: 7, marginTop: spacing.lg, overflow: 'hidden', borderRadius: radius.pill, backgroundColor: '#30383E' },
  progressFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  progressDescription: { marginTop: spacing.sm, color: '#AEB8BF', fontSize: typography.caption, lineHeight: 16 },
  conditionCard: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  sectionHeader: { marginBottom: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionKicker: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  sectionTitle: { marginTop: 4, color: colors.ink, fontSize: typography.section, fontWeight: '900' },
  statusPill: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: '#FDECEC' },
  statusPillComplete: { backgroundColor: colors.successSoft },
  statusPillText: { color: colors.danger, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  statusPillTextComplete: { color: colors.success },
  checkoutCard: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: '#353D44', backgroundColor: '#171D22' },
  checkoutLabel: { color: '#AEB8BF', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  checkoutNote: { marginTop: spacing.md, color: '#BCC5CB', fontSize: typography.caption, lineHeight: 17 },
  chanceBox: { marginBottom: spacing.lg, padding: spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: '#6B5A16', backgroundColor: '#2A2410' },
  chanceText: { flex: 1, color: '#F5DEA0', fontSize: typography.caption, lineHeight: 17 },
  primaryButton: { minHeight: controlSize.button, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary },
  primaryButtonText: { color: '#11161B', fontSize: typography.bodyStrong, fontWeight: '900' },
  secondaryButton: { minHeight: controlSize.button, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: '#586168', backgroundColor: '#171D22' },
  secondaryButtonText: { color: colors.surface, fontSize: typography.bodyStrong, fontWeight: '800' },
  resultCard: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: '#2F6F5A', backgroundColor: '#12251F' },
  failureCard: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: '#7F3333', backgroundColor: '#2B1717' },
  failureIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#FDECEC' },
  failureText: { marginTop: 4, color: '#E8B9B9', fontSize: typography.caption, lineHeight: 17 },
  resultHeading: { flexDirection: 'row', alignItems: 'center' },
  successIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.successSoft },
  resultCopy: { flex: 1, marginLeft: spacing.md },
  resultTitle: { color: colors.surface, fontSize: typography.section, fontWeight: '900' },
  resultText: { marginTop: 4, color: '#B7CFC6', fontSize: typography.caption },
  resultStats: { flexDirection: 'row', marginTop: spacing.lg, borderTopWidth: 1, borderTopColor: '#29493E' },
  resultStat: { flex: 1, minHeight: 82, alignItems: 'center', justifyContent: 'center' },
  resultDot: { width: 9, height: 9, borderRadius: 5 },
  resultValue: { marginTop: 5, color: colors.surface, fontSize: typography.title, fontWeight: '900' },
  resultLabel: { marginTop: 2, color: '#AFC3BB', fontSize: 9, textAlign: 'center' },
  actionDock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: spacing.md, paddingHorizontal: spacing.lg, borderTopWidth: 1, borderTopColor: '#353D44', backgroundColor: '#171D22' },
  dockSummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  dockLabel: { color: '#AEB8BF', fontSize: 9, fontWeight: '900', letterSpacing: 0.9 },
  dockPrice: { marginTop: 3, color: colors.surface, fontSize: typography.title, fontWeight: '900' },
  dockBalance: { alignItems: 'flex-end' },
  dockBalanceValue: { marginTop: 3, color: colors.primary, fontSize: typography.bodyStrong, fontWeight: '900' },
  dockPrimaryButton: { minHeight: controlSize.button, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary },
  dockSecondaryButton: { minHeight: controlSize.button, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: '#586168', backgroundColor: '#171D22' },
  dockActions: { flexDirection: 'row', gap: spacing.sm },
  flexButton: { flex: 1 },
  processingDock: { minHeight: controlSize.button, flexDirection: 'row', alignItems: 'center' },
  processingCopy: { flex: 1, marginLeft: spacing.md },
  processingTitle: { color: colors.surface, fontSize: typography.bodyStrong, fontWeight: '900' },
  processingText: { marginTop: 3, color: '#AEB8BF', fontSize: typography.caption },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xxl, backgroundColor: '#0D1115' },
  stateTitle: { color: colors.surface, fontSize: typography.title, fontWeight: '900' },
  stateText: { color: '#AEB8BF', fontSize: typography.body, lineHeight: 21, textAlign: 'center' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.78 },
});
