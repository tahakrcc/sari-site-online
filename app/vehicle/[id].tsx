import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { Vehicle3DModal } from '@/components/3d/Vehicle3DModal';
import { colors, radius, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { useVehicleById, useVehicleEvents, useMyVehicleDeclarationDefaults } from '@/hooks/useMarketData';
import { VehicleOwnershipRecord } from '@/types/vehicle';
import { usePlayerStore } from '@/store/player';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

export default function VehicleProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const vehicle = useVehicleById(id);
  const events = useVehicleEvents(id);
  const playerId = usePlayerStore((state) => state.player.id);
  const [show3D, setShow3D] = useState(false);

  const isOwner = vehicle?.currentOwner.type === 'player' && vehicle.currentOwner.id === playerId;
  const declarationDefaults = useMyVehicleDeclarationDefaults(isOwner && vehicle ? vehicle.id : undefined);
  const hasDamage = declarationDefaults ? Object.values(declarationDefaults.bodyParts).some(v => v === 'damaged') : false;
  const canScrap = declarationDefaults?.damageClass === 'heavy' || declarationDefaults?.damageClass === 'total_loss';


  if (!vehicle) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Araç Profili" compact onBack={() => router.back()} />
        <View style={styles.notFound}><Text style={styles.notFoundTitle}>Araç kaydı bulunamadı.</Text><Text style={styles.notFoundText}>Araç kimliği geçersiz veya kayıt artık erişilebilir değil.</Text></View>
      </View>
    );
  }

  const transfers = vehicle.ownershipHistory.slice(1).map((record, index) => ({
    id: `transfer-${record.id}`,
    previousOwner: vehicle.ownershipHistory[index].owner,
    newOwner: record.owner,
    transferredAt: record.acquiredAt,
    price: record.acquiredPrice,
  }));
  const firstPrice = vehicle.ownershipHistory[0]?.acquiredPrice ?? vehicle.lastSalePrice;
  const valueChange = firstPrice > 0 ? Math.round(((vehicle.lastSalePrice - firstPrice) / firstPrice) * 100) : 0;

  return (
    <View style={styles.screen}>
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
          <View style={styles.verifiedIcon}><AppIcon name="verified" size={20} color={colors.brandBlue} /></View>
          <View style={styles.identityCopy}>
            <Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model}{vehicle.specialName ? ` ${vehicle.specialName}` : ''} {vehicle.trim}</Text>
            <Pressable hitSlop={10} onPress={async () => { await Clipboard.setStringAsync(vehicle.id); Alert.alert('Kopyalandı', 'Araç kodu panoya kopyalandı.'); }}>
              <Text style={styles.vehicleId}>{vehicle.id}</Text>
            </Pressable>
          </View>
          <View style={styles.rarityBadge}><Text style={styles.rarityText}>{rarityLabel(vehicle.rarity)}</Text></View>
        </View>

        {isOwner && hasDamage && (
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
          <InfoRow label="Paket" value={vehicle.trim} />
          <InfoRow label="Model yılı" value={`${vehicle.year}`} />
          <InfoRow label="Kilometre" value={formatMileage(vehicle.mileage)} />
          <InfoRow label="Renk" value={vehicle.colorName} />
          <InfoRow label="Yakıt" value={vehicle.fuel} />
          <InfoRow label="Vites" value={vehicle.transmission} />
          <InfoRow label="Oluşturulma" value={formatDate(vehicle.createdAt)} />
        </Section>

        {vehicle.rarity !== 'standard' && <Section title="Koleksiyon kimliği"><InfoRow label="Özel ad" value={vehicle.specialName ?? 'Belirtilmedi'} /><InfoRow label="Nadirlik seviyesi" value={rarityLabel(vehicle.rarity)} accent />{vehicle.serialNumber && <InfoRow label="Seri numarası" value={vehicle.serialNumber} accent />}{vehicle.editionSize && <InfoRow label="Üretim adedi" value={`${vehicle.editionSize} adet`} />}<View style={styles.collectionProtection}><AppIcon name="shield" size={17} color={colors.primaryDark} /><Text style={styles.collectionProtectionText}>{vehicle.rarity === 'unique' ? 'Tekil koleksiyon kimliği sistem tarafından korunur; bu araç yeniden üretilemez.' : 'Seri numarası bu aracın koleksiyon geçmişi boyunca değişmez.'}</Text></View></Section>}

        <Section title="Değer bilgileri">
          <InfoRow label="Tahmini piyasa değeri" value={formatPrice(vehicle.marketValue)} accent />
          <InfoRow label="Son satış fiyatı" value={formatPrice(vehicle.lastSalePrice)} />
        </Section>

        <Section title="Mevcut sahip">
          <View style={styles.ownerRow}>
            <View style={styles.ownerAvatar}><Text style={styles.ownerInitials}>{initials(vehicle.currentOwner.displayName)}</Text></View>
            <View style={styles.ownerCopy}><Text style={styles.ownerName}>{vehicle.currentOwner.displayName}</Text><Text style={styles.ownerMeta}>{vehicle.currentOwner.type === 'system' ? 'Sistem hesabı' : 'Oyuncu hesabı'}</Text></View>
          </View>
        </Section>

        <View style={styles.lockedCondition}>
          <View style={styles.lockIcon}><AppIcon name="lock" size={21} color={colors.brandBlue} /></View>
          <View style={styles.lockCopy}>
            <Text style={styles.lockTitle}>Gerçek kondisyon bilgisi gizli</Text>
            <Text style={styles.lockText}>Motor, şanzıman, boya, değişen, hasar kaydı ve airbag durumu yalnızca ekspertiz sonrasında gösterilir.</Text>
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionHeadingText}>Sahiplik geçmişi</Text>
          <Text style={styles.sectionHeadingCount}>{vehicle.ownershipHistory.length} kayıt</Text>
        </View>
        <View style={styles.timeline}>
          {vehicle.ownershipHistory.map((record, index) => (
            <OwnershipItem key={record.id} record={record} current={index === vehicle.ownershipHistory.length - 1} first={index === 0} />
          ))}
        </View>

        <View style={styles.historySummary}>
          <HistoryStat label="İlk kayıt değeri" value={formatPrice(firstPrice)} />
          <HistoryStat label="Son devir değeri" value={formatPrice(vehicle.lastSalePrice)} />
          <HistoryStat label="Değer değişimi" value={`${valueChange >= 0 ? '+' : ''}%${valueChange}`} positive={valueChange >= 0} />
        </View>

        {events && events.length > 0 && (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionHeadingText}>Araç Olayları ve Kazalar</Text>
              <Text style={styles.sectionHeadingCount}>{events.length} olay</Text>
            </View>
            <View style={styles.timeline}>
              {events.map((event, index) => (
                <View key={event._id} style={styles.historyItem}>
                  <View style={styles.timelineRail}>
                    <View style={[styles.timelineDot, { backgroundColor: event.type === 'accident' ? colors.danger : colors.brandBlue }]} />
                    {index < events.length - 1 && <View style={styles.timelineLine} />}
                  </View>
                  <View style={styles.historyCard}>
                    <View style={styles.historyTop}>
                      <Text style={styles.historyOwner}>{event.title}</Text>
                      <Text style={styles.historyStatus}>{formatDate(event.createdAt)}</Text>
                    </View>
                    <Text style={styles.historyDate}>{event.description}</Text>
                    {event.location && <Text style={[styles.historyPrice, { fontSize: 10, color: colors.subtle }]}>{event.location}</Text>}
                  </View>
                </View>
              ))}
            </View>
          </>
        )}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionHeadingText}>Devir işlemleri</Text>
          <Text style={styles.sectionHeadingCount}>{transfers.length} satış</Text>
        </View>
        <View style={styles.transfers}>
          {transfers.map((transfer, index) => <View key={transfer.id} style={[styles.transferCard, index > 0 && styles.transferBorder]}><View style={styles.transferNumber}><Text style={styles.transferNumberText}>{String(index + 1).padStart(2, '0')}</Text></View><View style={styles.transferCopy}><View style={styles.transferOwners}><Text style={styles.transferOwner}>{transfer.previousOwner.displayName}</Text><AppIcon name="right" size={13} color={colors.subtle} /><Text style={[styles.transferOwner, styles.transferNewOwner]}>{transfer.newOwner.displayName}</Text></View><Text style={styles.transferDate}>{formatFullDate(transfer.transferredAt)}</Text><Text style={styles.transferId}>DOĞRULANMIŞ SAHİPLİK DEVRİ</Text></View><Text style={styles.transferPrice}>{formatPrice(transfer.price)}</Text></View>)}
          {transfers.length === 0 && <View style={styles.noTransfer}><Text style={styles.noTransferText}>Araç henüz ilk sahibinden başka bir oyuncuya devredilmedi.</Text></View>}
        </View>
      </ScrollView>
      <Vehicle3DModal visible={show3D} onClose={() => setShow3D(false)} brand={vehicle.brand} model={vehicle.model} model3dSlug={vehicle.model3d} />
    </View>
  );
}

function HistoryStat({ label, value, positive = false }: { label: string; value: string; positive?: boolean }) {
  return <View style={styles.historyStat}><Text style={styles.historyStatValue}>{value}</Text><Text style={styles.historyStatLabel}>{label}</Text>{positive && <View style={styles.positiveLine} />}</View>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{children}</View>;
}

function InfoRow({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={[styles.infoValue, accent && styles.infoAccent]}>{value}</Text></View>;
}

function OwnershipItem({ record, current, first }: { record: VehicleOwnershipRecord; current: boolean; first: boolean }) {
  return (
    <View style={styles.historyItem}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, current && styles.timelineDotCurrent]} />
        {!current && <View style={styles.timelineLine} />}
      </View>
      <View style={styles.historyCard}>
        <View style={styles.historyTop}><Text style={styles.historyOwner}>{record.owner.displayName}</Text><Text style={[styles.historyStatus, current && styles.currentStatus]}>{current ? 'ŞU AN' : first ? 'İLK SAHİP' : 'ÖNCEKİ SAHİP'}</Text></View>
        <Text style={styles.historyDate}>{formatDate(record.acquiredAt)} tarihinde devraldı</Text>
        <Text style={styles.historyPrice}>{formatPrice(record.acquiredPrice)}</Text>
      </View>
    </View>
  );
}

const rarityLabel = (rarity: 'standard' | 'special' | 'rare' | 'unique') => ({ standard: 'STANDART', special: 'ÖZEL', rare: 'NADİR', unique: 'TEKİL' })[rarity];
const formatDate = (value: string | number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));
const formatFullDate = (value: string | number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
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
  verifiedIcon: { width: 36, height: 36, borderWidth: 1, borderColor: '#D5E2E9', backgroundColor: '#F5F9FB', alignItems: 'center', justifyContent: 'center' },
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
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xxl, marginBottom: spacing.sm, paddingHorizontal: spacing.lg },
  sectionHeadingText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  sectionHeadingCount: { color: colors.brandBlue, fontSize: 9, fontWeight: '600' },
  timeline: { marginHorizontal: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  historySummary: { flexDirection: 'row', marginHorizontal: spacing.lg, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  historyStat: { flex: 1, minHeight: 66, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  historyStatValue: { color: colors.ink, fontSize: 10, fontWeight: '800' },
  historyStatLabel: { color: colors.muted, fontSize: 7, marginTop: 4 },
  positiveLine: { width: 20, height: 2, marginTop: 5, backgroundColor: colors.success },
  historyItem: { flexDirection: 'row', minHeight: 82 },
  timelineRail: { width: 24, alignItems: 'center' },
  timelineDot: { width: 10, height: 10, marginTop: 5, borderRadius: 5, borderWidth: 2, borderColor: colors.subtle, backgroundColor: colors.surface },
  timelineDotCurrent: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  timelineLine: { width: 1, flex: 1, backgroundColor: colors.border },
  historyCard: { flex: 1, paddingBottom: spacing.lg, marginLeft: spacing.sm },
  historyTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  historyOwner: { color: colors.text, fontSize: 11, fontWeight: '700' },
  historyStatus: { color: colors.muted, fontSize: 7, fontWeight: '700', letterSpacing: 0.5 },
  currentStatus: { color: colors.brandBlue },
  historyDate: { color: colors.muted, fontSize: 9, marginTop: 5 },
  historyPrice: { color: colors.ink, fontSize: 10, fontWeight: '700', marginTop: 5 },
  transfers: { marginHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  transferCard: { minHeight: 78, flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  transferBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  transferNumber: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  transferNumberText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  transferCopy: { flex: 1, marginLeft: spacing.md },
  transferOwners: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  transferOwner: { color: colors.muted, fontSize: 8, fontWeight: '700' },
  transferNewOwner: { color: colors.ink },
  transferDate: { color: colors.muted, fontSize: 7, marginTop: 5 },
  transferId: { color: colors.success, fontSize: 6, fontWeight: '800', letterSpacing: 0.4, marginTop: 4 },
  transferPrice: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', marginLeft: spacing.sm },
  noTransfer: { minHeight: 62, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  noTransferText: { color: colors.muted, fontSize: 8, textAlign: 'center' },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  notFoundTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  notFoundText: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: spacing.sm },
});
