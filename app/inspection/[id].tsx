import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { colors, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { useListingById, useVehicleById } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { calculateInspectionFee } from '@/types/inspection';
import { createOriginalBodyCondition } from '@/types/market';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function InspectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const listing = useListingById(id);
  const vehicle = useVehicleById(listing?.vehicleId);
  const player = usePlayerStore((state) => state.player);
  const reports = useQuery(api.inspections.myReports) ?? [];
  const runInspection = useMutation(api.inspections.runInspection);
  const [error, setError] = useState('');
  const report = reports.find((item) => item.listingId === id);
  const fee = calculateInspectionFee(listing?.price ?? 0);
  const roadVehicle = ['automobile', 'suv', 'electric', 'classic', 'commercial'].includes(listing?.category ?? 'automobile');
  const bodyParts = useMemo(() => {
    const map = createOriginalBodyCondition();
    if (!report) return map;
    const mutable = map as Record<string, string>;
    report.condition.paintedParts.forEach((partId) => { mutable[partId] = 'painted'; });
    report.condition.replacedParts.forEach((partId) => { mutable[partId] = 'replaced'; });
    return map;
  }, [report]);

  if (!listing || !vehicle) {
    return <View style={styles.screen}><MarketHeader title="Ekspertiz" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingTitle}>İlan veya araç kaydı bulunamadı.</Text></View></View>;
  }

  const startInspection = async () => {
    setError('');
    try {
      await runInspection({ listingGameId: listing.id });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Ekspertiz başlatılamadı.');
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title={report ? 'Bağımsız Durum Raporu' : roadVehicle ? 'Ekspertiz' : 'Durum Raporu'} compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.vehicleCard}>
          <View style={styles.vehicleIcon}><AppIcon name="document" size={24} color={colors.brandBlue} /></View>
          <View style={styles.vehicleCopy}><Text style={styles.vehicleTitle}>{listing.brand} {listing.model} {listing.trim}</Text><Text style={styles.vehicleMeta}>{listing.vehicleId} · {formatMileage(listing.mileage)}</Text></View>
          {report && <View style={styles.approved}><Text style={styles.approvedText}>ONAYLANDI</Text></View>}
        </View>

        {!report ? (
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
            <Pressable accessibilityLabel="Ekspertizi başlat" disabled={player.balance < fee || vehicle.currentOwner.id === player.id} onPress={startInspection} style={[styles.startButton, (player.balance < fee || vehicle.currentOwner.id === player.id) && styles.disabled]}><Text style={styles.startButtonText}>{vehicle.currentOwner.id === player.id ? 'Kendi Aracın İçin Kullanılamaz' : 'Ekspertizi Başlat'}</Text></Pressable>
            <Text style={styles.finePrint}>Onayladığında ücret bakiyenden düşer ve 25 XP kazanırsın.</Text>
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
              <InfoRow label="Hasar kaydı" value={report.condition.damageRecord ? formatPrice(report.condition.damageRecord) : 'Kayıt yok'} alert={report.condition.damageRecord > 0} />
              <InfoRow label="Airbag durumu" value={airbagLabel(report.condition.airbagStatus as 'original' | 'deployed' | 'repaired')} alert={report.condition.airbagStatus !== 'original'} />
              <InfoRow label="Kilometre" value={report.condition.mileageVerified ? 'Doğrulandı' : 'Doğrulanamadı'} alert={!report.condition.mileageVerified} />
            </View>
            {roadVehicle ? <><Text style={styles.sectionTitle}>Kaporta ekspertizi</Text><BodyConditionSelector value={bodyParts} readonly /></> : null}
            <View style={styles.securityNote}><AppIcon name="lock" size={18} color={colors.brandBlue} /><Text style={styles.securityText}>Bu rapor sistemdeki gerçek kondisyon kaydından oluşturuldu. Satıcının beyanından bağımsızdır.</Text></View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <View style={styles.metric}><View style={styles.metricTop}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>%{value}</Text></View><View style={styles.metricTrack}><View style={[styles.metricFill, { width: `${value}%` }]} /></View></View>;
}

function InfoRow({ label, value, alert = false }: { label: string; value: string; alert?: boolean }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={[styles.infoValue, alert && styles.alertValue]}>{value}</Text></View>;
}

const airbagLabel = (status: 'original' | 'deployed' | 'repaired') => ({ original: 'Orijinal', deployed: 'Açılmış', repaired: 'Onarılmış' })[status];
const formatReportDate = (value: string) => new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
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
});
