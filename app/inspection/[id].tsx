import { useScreenNow } from '@/hooks/useScreenNow';
import { permanentHistoryText } from '@/shared/vehicleHistory';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { InspectionComparison } from '@/components/vehicle/InspectionComparison';
import { colors, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { useAnyListing, useInspectionMutations, useInspectionPermission, useMessagingMutations, useMyInspectionForListing, useMyPendingInspectionForListing } from '@/hooks/api';
import { useInspectionTimers, inspectionRemainingMs, INSPECTION_DURATION_MS } from '@/store/inspection';
import { useListingById, useVehicleById } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { errorMessage } from '@/lib/errors';
import { calculateInspectionFee } from '@/types/inspection';
import { createOriginalBodyCondition, type Listing } from '@/types/market';

// Ekranda dönen "canlı" efekt satırları.
const LIVE_MESSAGES = [
  'Şasi numarası araç kaydıyla eşleştiriliyor…',
  'Boya kalınlığı panel panel taranıyor…',
  'Motor kompresyon değerleri okunuyor…',
  'Şanzıman ve aktarma tepkisi ölçülüyor…',
  'Airbag ve güvenlik modülleri sorgulanıyor…',
  'Hasar kaydı geçmişi doğrulanıyor…',
  'Kilometre tutarlılığı kontrol ediliyor…',
  'Süspansiyon ve fren balataları değerlendiriliyor…',
  'Elektronik arıza kodları taranıyor…',
  'Genel kondisyon puanı hesaplanıyor…',
];

export default function InspectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const activeListing = useListingById(id);
  const anyListing = useAnyListing(id);
  const listing = activeListing ?? (anyListing as unknown as Listing | undefined);
  const listingLookupComplete = anyListing !== undefined;
  const listingIsActive = Boolean(activeListing)
    || (anyListing as { status?: string } | null | undefined)?.status === 'active';
  const player = usePlayerStore((state) => state.player);
  const currentReport = useMyInspectionForListing(id);
  const pending = useMyPendingInspectionForListing(id);
  const permission = useInspectionPermission(id);
  const report = currentReport && !currentReport.isExpired ? currentReport : undefined;
  const vehicle = useVehicleById(report?.vehicleId ?? listing?.vehicleId);
  const { beginInspection } = useInspectionMutations();
  const { ensureThread, sendPreset } = useMessagingMutations();
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const timers = useInspectionTimers((s) => s.active);
  const startTimer = useInspectionTimers((s) => s.start);
  const clearTimer = useInspectionTimers((s) => s.clear);
  const active = timers[id];
  const now = useScreenNow(200, Boolean(active));
  const inspectionStarted = Boolean(active);
  const fee = calculateInspectionFee(listing?.price ?? 0);
  const conditionCategory = listing?.conditionCategory ?? listing?.category ?? 'automobile';
  const roadVehicle = ['automobile', 'suv', 'electric', 'classic', 'commercial'].includes(conditionCategory);
  const inspectionSteps = useMemo(() => roadVehicle ? [
    { icon: 'car' as const, title: 'Dış gövde kontrolü', description: 'Kaporta parçaları, boya ve değişen kayıtları taranır.' },
    { icon: 'settings' as const, title: 'Motor ve şanzıman', description: 'Mekanik kondisyon ve aktarma sistemi ölçülür.' },
    { icon: 'shield' as const, title: 'Güvenlik sistemleri', description: 'Airbag durumu ve hasar geçmişi doğrulanır.' },
    { icon: 'document' as const, title: 'Kilometre doğrulama', description: 'Araç kaydı ile ilan kilometresi karşılaştırılır.' },
  ] : [
    { icon: 'car' as const, title: 'Gövde ve yapı', description: 'Ana gövde ile yapısal kondisyon taranır.' },
    { icon: 'settings' as const, title: 'Mekanik sistemler', description: 'Motor, aktarım ve hareket sistemleri ölçülür.' },
    { icon: 'document' as const, title: 'Bakım geçmişi', description: 'Bakım ve kullanım kayıtları doğrulanır.' },
  ], [roadVehicle]);
  const bodyParts = useMemo(() => {
    const map = createOriginalBodyCondition(listing?.conditionCategory ?? listing?.category);
    if (!report) return map;
    const mutable = map as Record<string, string>;
    report.condition.localPaintedParts?.forEach((partId) => { mutable[partId] = 'local_paint'; });
    report.condition.paintedParts.forEach((partId) => { mutable[partId] = 'painted'; });
    report.condition.replacedParts.forEach((partId) => { mutable[partId] = 'replaced'; });
    return map;
  }, [listing?.category, listing?.conditionCategory, report]);

  // Sunucudaki istek uygulama kapatılıp açıldığında da süreci kaldığı yerden kurar.
  // Raporun tamamlanması cihaz zamanlayıcısına bağlı değildir.
  useEffect(() => {
    if (pending && pending.expiresAt > Date.now() && !report) {
      startTimer(id, pending.requestId, pending.startedAt);
    } else if (pending === null && currentReport !== undefined && active) {
      clearTimer(id);
    }
  }, [active, clearTimer, currentReport, id, pending, report, startTimer]);

  const startInspection = async () => {
    if (!listing || isStarting) return;
    setError('');
    setIsStarting(true);
    try {
      const request = await beginInspection({ listingGameId: listing.id });
      if (request.requestId) {
        const remaining = Math.max(0, request.readyAt - Date.now());
        const elapsed = Math.max(0, INSPECTION_DURATION_MS - remaining);
        startTimer(listing.id, request.requestId, Date.now() - elapsed);
      }
    } catch (cause) {
      setError(errorMessage(cause, 'Ekspertiz başlatılamadı. Lütfen tekrar dene.'));
    } finally {
      setIsStarting(false);
    }
  };

  const requestPermission = async () => {
    if (!listing || listing.sellerType !== 'player' || isRequestingPermission) return;
    setError('');
    setIsRequestingPermission(true);
    try {
      const threadId = await ensureThread({ otherPlayerId: listing.sellerId, listingGameId: listing.id });
      await sendPreset({ threadId, presetId: 'inspection_request', listingGameId: listing.id });
    } catch (cause) {
      setError(errorMessage(cause, 'Ekspertiz isteği gönderilemedi. Lütfen tekrar dene.'));
    } finally {
      setIsRequestingPermission(false);
    }
  };

  if (!listing || !vehicle) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Ekspertiz" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingTitle}>İlan veya araç kaydı bulunamadı.</Text></View></ScreenSafeArea>;
  }

  const elapsedMs = active ? Math.min(INSPECTION_DURATION_MS, now - active.startAt) : report ? INSPECTION_DURATION_MS : 0;
  const progressPct = Math.min(100, Math.round((elapsedMs / INSPECTION_DURATION_MS) * 100));
  const remainingMs = inspectionRemainingMs(active, now);
  const remainingLabel = `${Math.floor(remainingMs / 60000)}:${String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, '0')}`;
  const activeStep = Math.min(inspectionSteps.length - 1, Math.floor((elapsedMs / INSPECTION_DURATION_MS) * inspectionSteps.length));
  const liveMessage = LIVE_MESSAGES[Math.floor(elapsedMs / 2500) % LIVE_MESSAGES.length];
  const goToListingOrVehicle = () => {
    if (!report) return;
    if (listingIsActive) router.dismissTo(`/listing/${id}`);
    else router.dismissTo(`/vehicle/${report.vehicleId}`);
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader
        title={report ? 'Ekspertiz Raporu' : 'Ekspertiz'}
        compact
        onBack={() => router.back()}
        hideActions={Boolean(report)}
        rightAction={report && listingLookupComplete ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={listingIsActive ? 'İlana git' : 'Araç detayına git'}
            onPress={goToListingOrVehicle}
            style={styles.listingLink}
          >
            <Text style={styles.listingLinkText}>{listingIsActive ? 'İLANA GİT' : 'ARACA GİT'}</Text>
            <AppIcon name="right" size={14} color={colors.ink} />
          </Pressable>
        ) : undefined}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.vehicleCard}>
          <View style={styles.vehicleIcon}><AppIcon name="document" size={24} color={colors.brandBlue} /></View>
          <View style={styles.vehicleCopy}><Text style={styles.vehicleTitle}>{listing.brand} {listing.model} {listing.trim}</Text><Text style={styles.vehicleMeta}>{listing.vehicleId} · {formatMileage(listing.mileage)}</Text></View>
          {report && <View style={styles.approved}><Text style={styles.approvedText}>ONAYLANDI</Text></View>}
        </View>

        {!report ? inspectionStarted ? (
          <View style={styles.wizard}>
            <View style={styles.scanHead}>
              <View style={styles.scanRing}>
                <Text style={styles.scanRingPct}>%{progressPct}</Text>
                <Text style={styles.scanRingLabel}>tamamlandı</Text>
              </View>
              <View style={styles.scanHeadCopy}>
                <Text style={styles.scanCountdown}>{remainingLabel}</Text>
                <Text style={styles.scanCountdownLabel}>tahmini kalan süre</Text>
              </View>
            </View>
            <View style={styles.wizardTrack}><View style={[styles.wizardFill, { width: `${progressPct}%` }]} /></View>
            <View style={styles.liveRow}>
              <ActivityIndicator size="small" color={colors.brandBlue} />
              <Text style={styles.liveText} numberOfLines={1}>{liveMessage}</Text>
            </View>
            <View style={styles.stepList}>
              {inspectionSteps.map((step, index) => {
                const done = index < activeStep;
                const active = index === activeStep;
                return (
                  <View key={step.title} style={[styles.stepRow, active && styles.stepRowActive]}>
                    <View style={[styles.stepDot, done && styles.stepDotDone, active && styles.stepDotActive]}>
                      {done ? <AppIcon name="verified" size={13} color={colors.surface} /> : active ? <ActivityIndicator size="small" color={colors.brandBlue} /> : null}
                    </View>
                    <View style={styles.stepCopy}>
                      <Text style={[styles.stepTitle, !done && !active && styles.stepTitlePending]}>{step.title}</Text>
                      <Text style={styles.stepStatus}>{done ? '✓ Tamamlandı' : active ? 'İnceleniyor…' : 'Sırada bekliyor'}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
            {error ? <View style={styles.errorBox}><AppIcon name="warning" size={18} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}
            <Text style={styles.finePrint}>Bu ekrandan ayrılabilirsin. Rapor tamamlandığında otomatik açılır ve ücret o an bakiyenden bir kez düşer.</Text>
          </View>
        ) : (
          <>
            <View style={styles.intro}>
              <AppIcon name="shield" size={30} color={colors.brandBlue} />
              <Text style={styles.introTitle}>Gerçek vasıta durumunu öğren</Text>
              <Text style={styles.introText}>Satıcının ilan beyanından bağımsız sistem kaydı incelenir. Rapor yalnızca senin hesabında açılır.</Text>
            </View>
            <View style={styles.scope}>
              {(roadVehicle ? ['Motor ve şanzıman durumu', 'Boyalı ve değişen parçalar', 'Hasar kaydı ve airbag', 'Kilometre doğruluğu', 'Genel kondisyon puanı'] : ['Motor ve mekanik sistemler', 'Gövde ve yapısal durum', 'Bakım geçmişi', 'Kullanım doğruluğu', 'Genel kondisyon puanı']).map((item) => <View key={item} style={styles.scopeRow}><AppIcon name="verified" size={17} color={colors.success} /><Text style={styles.scopeText}>{item}</Text></View>)}
            </View>
            <View style={styles.payment}>
              <Text style={styles.paymentLabel}>EKSPERTİZ ÜCRETİ</Text><Text style={styles.paymentPrice}>{formatPrice(fee)}</Text>
              <View style={styles.paymentLine}><Text style={styles.paymentMeta}>Mevcut bakiye</Text><Text style={styles.paymentMetaValue}>{formatPrice(player.balance)}</Text></View>
              <View style={styles.paymentLine}><Text style={styles.paymentMeta}>İşlem sonrası</Text><Text style={styles.paymentMetaValue}>{formatPrice(Math.max(0, player.balance - fee))}</Text></View>
            </View>
            {error ? <View style={styles.errorBox}><AppIcon name="warning" size={18} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}
            {permission === 'pending' || permission === 'denied' || permission === 'not_requested' ? <>
              <Text style={styles.finePrint}>{permission === 'pending' ? 'İstek satıcıya gönderildi. Kabul ederse ücretli ekspertizi başlatabilirsin.' : permission === 'denied' ? 'Satıcı ekspertize izin vermedi. İzin olmadan ekspertiz yapılamaz.' : 'Ekspertiz için ilan sahibinin onayı gerekiyor. İstek göndermek ücretsizdir.'}</Text>
              {permission !== 'pending' ? <Pressable accessibilityRole="button" accessibilityLabel={permission === 'denied' ? 'Ekspertiz iznini yeniden iste' : 'Satıcıdan ekspertiz izni iste'} disabled={isRequestingPermission} onPress={requestPermission} style={[styles.startButton, isRequestingPermission && styles.disabled]}><Text style={styles.startButtonText}>{isRequestingPermission ? 'İstek gönderiliyor…' : permission === 'denied' ? 'YENİDEN İZİN İSTE' : 'SATICIDAN İZİN İSTE'}</Text></Pressable> : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Satıcıyla konuş" onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: listing.sellerId, listingId: listing.id } })} style={styles.permissionConversation}><Text style={styles.permissionConversationText}>SATICIYLA KONUŞ</Text></Pressable>
            </> : <>
              <Pressable accessibilityLabel="Ekspertizi başlat" disabled={isStarting || player.balance < fee || permission === undefined} onPress={startInspection} style={[styles.startButton, (isStarting || player.balance < fee || permission === undefined) && styles.disabled]}><Text style={styles.startButtonText}>{isStarting ? 'Başlatılıyor…' : 'Ekspertizi Başlat'}</Text></Pressable>
              <Text style={styles.finePrint}>Rapor tamamlandığında ücret bakiyenden bir kez düşer ve 25 XP kazanırsın.</Text>
            </>}
          </>
        ) : (
          <>
            <View style={styles.reportHeader}>
              <View><Text style={styles.reportEyebrow}>GENEL KONDİSYON</Text><Text style={styles.reportScore}>%{report.condition.overallPercent}</Text></View>
              <View style={styles.reportMeta}><Text style={styles.reportMetaText}>{formatReportDate(report.inspectedAt)}</Text><Text style={styles.reportMetaText}>{report.id.slice(-8).toUpperCase()}</Text></View>
            </View>
            <View style={styles.metrics}>
              <Metric label="Motor" value={report.condition.enginePercent} />
              <Metric label={roadVehicle ? 'Şanzıman' : 'Mekanik'} value={report.condition.transmissionPercent} />
              <Metric label={roadVehicle ? 'Kaporta' : 'Gövde'} value={report.condition.bodyPercent} />
            </View>
            <View style={styles.reportTable}>
              {report.condition.permanentHistory && <InfoRow label="Kalıcı geçmiş" value={permanentHistoryText(report.condition.permanentHistory)} alert={report.condition.permanentHistory.hasTotalLossHistory} />}
              <InfoRow label="Hasar kaydı" value={report.condition.damageRecordKnown === false ? 'Bilinmiyor' : report.condition.damageRecord ? formatPrice(report.condition.damageRecord) : 'Kayıt yok'} alert={report.condition.damageRecordKnown !== false && report.condition.damageRecord > 0} />
              <InfoRow label="Airbag durumu" value={airbagLabel(report.condition.airbagStatus as 'original' | 'deployed' | 'repaired')} alert={report.condition.airbagStatus !== 'original'} />
              <InfoRow label="Kilometre" value={report.condition.mileageVerified ? 'Doğrulandı' : 'Doğrulanamadı'} alert={!report.condition.mileageVerified} />
            </View>
            {report.condition.scrapNote && (
              <View style={[styles.securityNote, { borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }]}>
                <AppIcon name="warning" size={18} color={colors.danger} />
                <Text style={[styles.securityText, { color: colors.danger, fontWeight: '700' }]}>{report.condition.scrapNote}</Text>
              </View>
            )}
            <Text style={styles.sectionTitle}>İlan beyanı ile karşılaştırma</Text>
            <InspectionComparison declaration={listing.sellerDeclaration} condition={report.condition} listingMileage={listing.mileage} category={listing.conditionCategory ?? listing.category} />
            <><Text style={styles.sectionTitle}>{roadVehicle ? 'Kaporta ekspertizi' : 'Hasarlı parçalar'}</Text><BodyConditionSelector value={bodyParts} category={listing.conditionCategory ?? listing.category} readonly /></>
            <View style={styles.securityNote}><AppIcon name="lock" size={18} color={colors.brandBlue} /><Text style={styles.securityText}>Bu rapor sistemdeki gerçek kondisyon kaydından oluşturuldu. Satıcının beyanından bağımsızdır.</Text></View>
          </>
        )}
      </ScrollView>
    </ScreenSafeArea>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <View style={styles.metric}><View style={styles.metricTop}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>%{value}</Text></View><View style={styles.metricTrack}><View style={[styles.metricFill, { width: `${value}%` }]} /></View></View>;
}

function InfoRow({ label, value, alert = false }: { label: string; value: string; alert?: boolean }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={[styles.infoValue, alert && styles.alertValue]}>{value}</Text></View>;
}

const airbagLabel = (status: 'original' | 'deployed' | 'repaired') => ({ original: 'Orijinal', deployed: 'Açılmış', repaired: 'Onarılmış' })[status];
const formatReportDate = (value: string) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listingLink: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, borderRadius: 5, backgroundColor: colors.primary },
  listingLinkText: { color: colors.ink, fontSize: 8, fontWeight: '900' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  vehicleCard: { minHeight: 68, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleIcon: { width: 40, height: 40, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' },
  vehicleCopy: { flex: 1, marginLeft: spacing.md },
  vehicleTitle: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  vehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  approved: { paddingHorizontal: 7, paddingVertical: 5, borderWidth: 1, borderColor: '#A7D4C2', backgroundColor: colors.successSoft },
  approvedText: { color: colors.success, fontSize: 7, fontWeight: '700', letterSpacing: 0.5 },
  intro: { alignItems: 'center', marginTop: spacing.sm, padding: spacing.xxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  introTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', marginTop: spacing.md },
  introText: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: spacing.sm },
  scope: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  scopeRow: { minHeight: 43, flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, borderBottomColor: '#ECECEC' },
  scopeText: { color: colors.text, fontSize: 10, fontWeight: '600' },
  payment: { marginTop: spacing.sm, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface },
  paymentLabel: { color: colors.muted, fontSize: 8, fontWeight: '700', letterSpacing: 0.8 },
  paymentPrice: { color: colors.brandBlue, fontSize: 24, fontWeight: '800', marginTop: 6 },
  paymentLine: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md },
  paymentMeta: { color: colors.muted, fontSize: 9 },
  paymentMetaValue: { color: colors.text, fontSize: 9, fontWeight: '700' },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' },
  errorText: { flex: 1, color: colors.danger, fontSize: 9 },
  startButton: { height: 50, marginTop: spacing.lg, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  startButtonText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  permissionConversation: { minHeight: 44, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  permissionConversationText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
  finePrint: { color: colors.muted, fontSize: 8, textAlign: 'center', marginTop: spacing.sm },
  reportHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.success, backgroundColor: colors.surface },
  reportEyebrow: { color: colors.muted, fontSize: 8, fontWeight: '700', letterSpacing: 0.8 },
  reportScore: { color: colors.success, fontSize: 32, fontWeight: '800', marginTop: 3 },
  reportMeta: { alignItems: 'flex-end', gap: 5 },
  reportMetaText: { color: colors.muted, fontSize: 8 },
  metrics: { marginTop: spacing.sm, padding: spacing.lg, gap: spacing.lg, backgroundColor: colors.surface },
  metric: { gap: 6 },
  metricTop: { flexDirection: 'row', justifyContent: 'space-between' },
  metricLabel: { color: colors.text, fontSize: 10, fontWeight: '600' },
  metricValue: { color: colors.brandBlue, fontSize: 10, fontWeight: '700' },
  metricTrack: { height: 5, backgroundColor: '#E5E8EA' },
  metricFill: { height: 5, backgroundColor: colors.brandBlue },
  reportTable: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, backgroundColor: colors.surface },
  infoRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#ECECEC' },
  infoLabel: { color: colors.muted, fontSize: 10 },
  infoValue: { color: colors.success, fontSize: 10, fontWeight: '700' },
  alertValue: { color: colors.danger },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.xl, marginBottom: spacing.sm },
  securityNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  missingTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  wizard: { marginTop: spacing.sm },
  scanHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F4FAFC' },
  scanRing: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  scanRingPct: { color: colors.brandBlue, fontSize: 18, fontWeight: '900' },
  scanRingLabel: { color: colors.muted, fontSize: 7, fontWeight: '700' },
  scanHeadCopy: { flex: 1 },
  scanCountdown: { color: colors.ink, fontSize: 30, fontWeight: '900' },
  scanCountdownLabel: { color: colors.muted, fontSize: 9, marginTop: 2 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.ink },
  liveText: { flex: 1, color: colors.primary, fontSize: 10, fontWeight: '700' },
  stepList: { marginTop: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  stepRowActive: { backgroundColor: '#F4FAFC' },
  stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  stepDotDone: { borderColor: colors.success, backgroundColor: colors.success },
  stepDotActive: { borderColor: colors.brandBlue },
  stepCopy: { flex: 1 },
  stepTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  stepTitlePending: { color: colors.subtle },
  stepStatus: { color: colors.muted, fontSize: 8, marginTop: 2 },
  wizardProgressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  wizardEyebrow: { color: colors.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  wizardPercent: { color: colors.brandBlue, fontSize: 12, fontWeight: '900' },
  wizardTrack: { height: 6, marginTop: spacing.sm, backgroundColor: '#DCE3E7' },
  wizardFill: { height: '100%', backgroundColor: colors.primary },
  wizardCard: { alignItems: 'center', marginTop: spacing.md, padding: spacing.xxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  wizardIcon: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0F7FA' },
  wizardTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'center', marginTop: spacing.lg },
  wizardText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: spacing.sm },
  scanRows: { alignSelf: 'stretch', marginTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border },
  scanRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  scanText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  skipButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  skipText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
});
