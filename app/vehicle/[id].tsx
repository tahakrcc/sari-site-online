import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams } from 'expo-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery } from 'convex/react';
import { brokerageInspectionApi } from '@/shared/brokerageInspectionApi';
import { BrokerageReport } from '@/components/brokerage/brokerage-inspection';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { BrandIdentityMark } from '@/components/ui/BrandIdentityMark';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { vehicleModelSlug } from '@/data/catalog';
import { useModelUrl } from '@/hooks/useVehicleModel';
import { colors, radius, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { useVehicleByIdRaw, useMyVehicleDeclarationDefaults } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

const Vehicle3DModal = lazy(() => import('@/components/3d/Vehicle3DModal').then(module => ({ default: module.Vehicle3DModal })));

export default function VehicleProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const vehicle = useVehicleByIdRaw(id);
  const playerId = usePlayerStore((state) => state.player.id);
  const isOwner = vehicle?.currentOwner.type === 'player' && vehicle.currentOwner.id === playerId;
  const [show3D, setShow3D] = useState(false);
  useModelUrl(vehicle?.model3d ?? (vehicle ? vehicleModelSlug(vehicle.brand, vehicle.model) : undefined));
  useEffect(() => {
    if (!vehicle) return;
    const timer = setTimeout(() => { void import('@/components/3d/Vehicle3DModal'); }, 1_000);
    return () => clearTimeout(timer);
  }, [vehicle?.id]);
  const inspectionReports = useQuery(brokerageInspectionApi.vehicleReports, isOwner && vehicle ? { vehicleGameId: vehicle.id } : 'skip');

  const declarationDefaults = useMyVehicleDeclarationDefaults(isOwner && vehicle ? vehicle.id : undefined);
  const hasDamage = declarationDefaults ? Object.values(declarationDefaults.bodyParts).some(v => v === 'damaged') : false;
  const canScrap = declarationDefaults?.damageClass === 'heavy' || declarationDefaults?.damageClass === 'total_loss';


  if (vehicle === undefined) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Araç Profili" compact onBack={() => router.back()} />
        <View style={styles.notFound}><ActivityIndicator color={colors.brandBlue} /></View>
      </ScreenSafeArea>
    );
  }

  if (vehicle === null) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Araç Profili" compact onBack={() => router.back()} />
        <View style={styles.notFound}><Text style={styles.notFoundTitle}>Araç kaydı bulunamadı.</Text><Text style={styles.notFoundText}>Araç kimliği geçersiz veya kayıt artık erişilebilir değil.</Text></View>
      </ScreenSafeArea>
    );
  }

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Araç Profili" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroSection}>
          <View style={styles.heroMedia}>
            <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} resizeMode="contain" style={styles.heroVehiclePhoto} />
            <View pointerEvents="none" style={styles.heroCategoryBadge}>
              <Text style={styles.heroCategoryText}>{vehicle.categoryLabel ?? 'ARAÇ'}</Text>
            </View>
            <Pressable accessibilityLabel="Aracı 3D görüntüle" onPress={() => setShow3D(true)} style={styles.doorButton}>
              <AppIcon name="car" size={15} color={colors.ink} />
              <Text style={styles.doorButtonText}>3D Gör</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.identityHeader}>
          <View style={styles.brandMark}>
            <BrandIdentityMark brand={vehicle.brand} model={vehicle.model} size={36} />
          </View>
          <View style={styles.identityCopy}>
            <Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model}{vehicle.specialName ? ` ${vehicle.specialName}` : ''} {vehicle.trim}</Text>
            <Pressable hitSlop={10} onPress={async () => { await Clipboard.setStringAsync(vehicle.id); Alert.alert('Kopyalandı', 'Araç kodu panoya kopyalandı.'); }}>
              <Text style={styles.vehicleId}>{vehicle.id}</Text>
            </Pressable>
          </View>
          <View style={styles.rarityBadge}><Text style={styles.rarityText}>{rarityLabel(vehicle.rarity)}</Text></View>
        </View>

        {isOwner && !vehicle.collectibleOnly && hasDamage && (
          <View style={styles.damageWarning}>
            <View style={styles.damageWarningHeader}>
              <AppIcon name="close" size={20} color={colors.danger} />
              <Text style={styles.damageWarningTitle}>Araç Hasarlı Durumda!</Text>
            </View>
            <Text style={styles.damageWarningText}>Bu aracı ilana koyabilmek için hasarlı parçalarını tamir ettirmeniz veya hurdacıya düşük bir fiyata satmanız gerekmektedir.</Text>
            <View style={styles.damageActions}>
              <Pressable style={styles.repairButton} onPress={() => router.push(`/vehicle/repair/${vehicle.id}`)}>
                <Text style={styles.repairButtonText}>Tamir Et</Text>
              </Pressable>
              {canScrap ? (
                <Pressable style={styles.scrapButton} onPress={() => router.push(`/vehicle/scrap/${vehicle!.id}`)}>
                  <Text style={styles.scrapButtonText}>Hurdaya Git</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        )}

        <Section title="Araç kimliği">
          <InfoRow label="Marka / Model" value={`${vehicle.brand} ${vehicle.model}`} />
          {vehicle.collectibleOnly ? <InfoRow label="Tür" value="Numaralı koleksiyon aracı" accent /> : <>
            <InfoRow label="Paket" value={vehicle.trim} />
            <InfoRow label="Model yılı" value={`${vehicle.year}`} />
            <InfoRow label="Kilometre" value={formatMileage(vehicle.mileage)} />
            <InfoRow label="Renk" value={vehicle.colorName} />
            <InfoRow label="Yakıt" value={vehicle.fuel} />
            <InfoRow label="Vites" value={vehicle.transmission} />
          </>}
          <InfoRow label="Oluşturulma" value={formatDate(vehicle.createdAt)} />
        </Section>

        {vehicle.rarity !== 'standard' && <Section title="Koleksiyon kimliği">{!vehicle.collectibleOnly && vehicle.specialName ? <InfoRow label="Özel ad" value={vehicle.specialName} /> : null}<InfoRow label="Nadirlik seviyesi" value={rarityLabel(vehicle.rarity)} accent />{vehicle.serialNumber && <InfoRow label="Seri numarası" value={vehicle.serialNumber} accent />}{vehicle.editionSize && <InfoRow label="Seri adedi" value={`${vehicle.editionSize} adet`} />}<View style={styles.collectionProtection}><AppIcon name="shield" size={17} color={colors.primaryDark} /><Text style={styles.collectionProtectionText}>{vehicle.rarity === 'unique' ? 'Tekil koleksiyon kimliği sistem tarafından korunur; bu araç yeniden üretilemez.' : 'Seri numarası bu aracın koleksiyon geçmişi boyunca değişmez.'}</Text></View></Section>}

        {!vehicle.collectibleOnly && <Section title="Değer bilgileri">
          <InfoRow label="Tahmini piyasa değeri" value={formatPrice(vehicle.marketValue)} accent />
          {isOwner && <InfoRow label="Alış fiyatın" value={formatPrice(vehicle.lastSalePrice)} />}
        </Section>}

        {isOwner && !vehicle.collectibleOnly && <View style={styles.quickSellSection}>
          <View style={styles.quickSellCopy}><Text style={styles.quickSellTitle}>Hızlı Sat</Text><Text style={styles.quickSellDescription}>Teklifini gör, beklemeden sistem pazarına sat.</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Hızlı Sat teklifini gör" onPress={() => router.push(`/vehicle/quick-sell/${vehicle.id}`)} style={styles.quickSellButton}><Text style={styles.quickSellButtonText}>TEKLİFİ GÖR</Text></Pressable>
        </View>}

        <Section title="Mevcut sahip">
          <View style={styles.ownerRow}>
            <View style={styles.ownerAvatar}><Text style={styles.ownerInitials}>{initials(vehicle.currentOwner.displayName)}</Text></View>
            <View style={styles.ownerCopy}><Text style={styles.ownerName}>{vehicle.currentOwner.displayName}</Text><Text style={styles.ownerMeta}>{vehicle.currentOwner.type === 'system' ? 'Sistem hesabı' : 'Oyuncu hesabı'}</Text></View>
          </View>
        </Section>

        {isOwner && inspectionReports && inspectionReports.length > 0 && <Section title="Satın alma öncesi ekspertiz">
          <Text style={styles.lockText}>Bu raporlar satın alma öncesindeki durumu gösterir. Sonraki kullanım ve onarımları içermez.</Text>
          {inspectionReports.map(row => row.report && <BrokerageReport key={row.id} report={row.report} />)}
        </Section>}
        {isOwner && inspectionReports === undefined && !vehicle.collectibleOnly && <ActivityIndicator accessibilityLabel="Ekspertiz raporları yükleniyor" color={colors.brandBlue} />}
        {!vehicle.collectibleOnly && (!isOwner || inspectionReports?.length === 0) && <View style={styles.lockedCondition}>
          <View style={styles.lockIcon}><AppIcon name="lock" size={21} color={colors.brandBlue} /></View>
          <View style={styles.lockCopy}>
            <Text style={styles.lockTitle}>Gerçek kondisyon bilgisi gizli</Text>
            <Text style={styles.lockText}>Motor, şanzıman, boya, değişen, hasar kaydı ve airbag durumu yalnızca ekspertiz sonrasında gösterilir.</Text>
          </View>
        </View>}

      </ScrollView>
      {show3D ? <Suspense fallback={<ActivityIndicator accessibilityLabel="3D görünüm hazırlanıyor" color={colors.brandBlue} />}>
        <Vehicle3DModal visible onClose={() => setShow3D(false)} brand={vehicle.brand} model={vehicle.model} model3dSlug={vehicle.model3d} />
      </Suspense> : null}
    </ScreenSafeArea>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{children}</View>;
}

function InfoRow({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={[styles.infoValue, accent && styles.infoAccent]}>{value}</Text></View>;
}

const rarityLabel = (rarity: 'standard' | 'special' | 'rare' | 'unique') => ({ standard: 'STANDART', special: 'ÖZEL', rare: 'NADİR', unique: 'TEKİL' })[rarity];
const formatDate = (value: string | number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));
const initials = (value: string) => value.split(' ').slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase(runtimeLocaleTag());

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  heroSection: { width: '100%', padding: spacing.md },
  heroMedia: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: '#D5D8DA', backgroundColor: colors.surface, boxShadow: '0 2px 8px rgba(17,17,17,0.08)' },
  heroVehiclePhoto: { width: '100%', height: '100%', alignSelf: 'center', backgroundColor: colors.surface, transform: [{ scale: 1.18 }] },
  heroCategoryBadge: { position: 'absolute', left: 10, top: 10, minHeight: 25, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: 'rgba(29,29,29,0.9)' },
  heroCategoryText: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  doorButton: { position: 'absolute', right: 10, bottom: 10, minWidth: 88, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: colors.primary, boxShadow: '0 2px 6px rgba(17,17,17,0.18)' },
  doorButtonText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
  content: { paddingBottom: spacing.xxxl },
  damageWarning: { marginHorizontal: spacing.lg, marginTop: spacing.md, padding: spacing.md, backgroundColor: '#FFF5F5', borderWidth: 1, borderColor: '#F5C2C7', borderRadius: radius.md },
  damageWarningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  damageWarningTitle: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  damageWarningText: { color: colors.danger, fontSize: 10, lineHeight: 15, marginBottom: spacing.md },
  damageActions: { flexDirection: 'row', gap: spacing.sm },
  repairButton: { flex: 1, height: 44, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  repairButtonText: { color: colors.surface, fontSize: 12, fontWeight: '800' },
  scrapButton: { flex: 1, height: 44, backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  scrapButtonText: { color: colors.danger, fontSize: 12, fontWeight: '800' },
  identityHeader: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  brandMark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  identityCopy: { flex: 1, marginLeft: spacing.md },
  vehicleName: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  vehicleId: { color: colors.brandBlue, fontSize: 10, fontWeight: '700', letterSpacing: 0.6, marginTop: 4 },
  rarityBadge: { borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', paddingHorizontal: 7, paddingVertical: 5 },
  rarityText: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', letterSpacing: 0.5 },
  section: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, backgroundColor: colors.surface },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: spacing.sm },
  collectionProtection: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  collectionProtectionText: { flex: 1, color: '#67591B', fontSize: 8, lineHeight: 13 },
  infoRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#ECECEC' },
  infoLabel: { color: colors.muted, fontSize: 10 },
  infoValue: { maxWidth: '58%', color: colors.text, fontSize: 10, fontWeight: '600', textAlign: 'right' },
  infoAccent: { color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  quickSellSection: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  quickSellCopy: { flex: 1 },
  quickSellTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  quickSellDescription: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  quickSellButton: { minHeight: 40, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderRadius: radius.sm },
  quickSellButtonText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  ownerRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#ECECEC' },
  ownerAvatar: { width: 38, height: 38, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' },
  ownerInitials: { color: colors.brandBlue, fontSize: 10, fontWeight: '700' },
  ownerCopy: { marginLeft: spacing.md },
  ownerName: { color: colors.text, fontSize: 11, fontWeight: '700' },
  ownerMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  lockedCondition: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#D6E3E9', backgroundColor: '#F4F8FA' },
  lockIcon: { width: 40, height: 40, borderWidth: 1, borderColor: '#CADCE5', alignItems: 'center', justifyContent: 'center' },
  lockCopy: { flex: 1, marginLeft: spacing.md },
  lockTitle: { color: colors.brandBlue, fontSize: 11, fontWeight: '700' },
  lockText: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4 },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  notFoundTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  notFoundText: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: spacing.sm },
});
