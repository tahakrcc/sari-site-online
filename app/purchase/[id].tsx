import { SafeAreaView } from 'react-native-safe-area-context';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { errorMessage } from '@/lib/errors';
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { vehiclePartLabel } from "@/shared/vehicleParts";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useState } from "react";
import { useScreenNow } from '@/hooks/useScreenNow';
import { currentNegotiationChoices, negotiationChoices } from '@/shared/emergencyNegotiation';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { InspectionComparison } from "@/components/vehicle/InspectionComparison";
import { PurchaseShowroom } from "@/components/vehicle/PurchaseShowroom";
import { useModelUrl } from "@/hooks/useVehicleModel";
import { vehicleModelSlug } from "@/data/catalog";
import { useSettings } from "@/store/settings";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { ScreenState } from '@/components/ui/ScreenState';
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import { colors, spacing } from "@/constants/theme";
import { formatMileage, formatPrice } from "@/data/mock";
import { formatDateTime } from "@/lib/dateTime";
import {
  useMyReports,
  useMyPurchaseForListing,
  usePurchaseReadiness,
  usePurchaseMutations,
  useMyReviewForTransaction,
  useReviewMutations,
} from "@/hooks/api";
import { useListingByIdRaw, useVehicleByIdRaw } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { canBuyerReviewSeller } from "@/shared/reviewEligibility";
import { retryPurchaseOnce } from '@/lib/purchaseRetry';

export default function PurchaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const isFocused = useIsFocused();
  const now = useScreenNow(1000, isFocused);
  const listingRaw = useListingByIdRaw(id);
  const listing = listingRaw ?? undefined;
  const raw = useMyPurchaseForListing(id);
  const readiness = usePurchaseReadiness(id);
  const actual = useQuery(api.emergencyListings.actualCondition, raw && id ? { listingGameId: id } : "skip");
  const negotiation = useQuery(api.emergencyListings.myNegotiation, listing?.kind === 'emergency' && !raw && id ? { listingGameId: id } : 'skip');
  const negotiate = useMutation(api.emergencyListings.negotiate);
  const purchaseNegotiated = useMutation(api.emergencyListings.purchaseNegotiated);
  const { purchaseListing } = usePurchaseMutations();
  const { dismissReviewPrompt } = useReviewMutations();
  const transactionReviewed = useMyReviewForTransaction(raw?.id);
  const player = usePlayerStore((state) => state.player);
  const transaction = raw
    ? {
        id: raw.id,
        price: raw.price,
        completedAt: new Date(raw.completedAt).toISOString(),
        buyer: { displayName: raw.buyerName, type: "player" as const },
        seller: { displayName: raw.sellerName, type: raw.sellerType },
        vehicleId: raw.vehicleGameId,
      }
    : undefined;
  const vehicleId = transaction?.vehicleId ?? listing?.vehicleId;
  const vehicleRaw = useVehicleByIdRaw(vehicleId);
  const vehicle = vehicleRaw ?? undefined;
  const myReports = useMyReports();
  const inspectionDone = myReports.some((report) => report.listingId === id);
  const [error, setError] = useState("");
  const [purchasing, setPurchasing] = useState(false);
  const [negotiating, setNegotiating] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [showStamp, setShowStamp] = useState(false);
  const [dismissingReview, setDismissingReview] = useState(false);
  const [closedReviewId, setClosedReviewId] = useState<string>();
  const acknowledgePurchase = useMutation(api.saleCelebrations.acknowledgePurchase);
  const celebration = useSettings((state) => state.celebration);
  const showroomUrl = useModelUrl(celebration && isFocused && vehicle && (!transaction || purchasing || showStamp)
    ? vehicle.model3d ?? vehicleModelSlug(vehicle.brand, vehicle.model) : undefined);
  const showroom = celebration ? <PurchaseShowroom key="purchase-showroom"
    glbUrl={showroomUrl} active={showStamp} processing={purchasing} focused={isFocused}
    vehicleName={vehicle ? `${vehicle.brand} ${vehicle.model}` : ''}
    onDone={() => {
      setShowStamp(false);
      void acknowledgePurchase({ listingGameId: id }).catch(() => {});
    }} /> : null;

  if (id && (listingRaw === undefined || raw === undefined || (vehicleId && vehicleRaw === undefined))) {
    return <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Satın Alma" compact onBack={() => router.back()} />
      <ScreenState kind="loading" title="Satın alma bilgileri yükleniyor" />
    </ScreenSafeArea>;
  }

  if ((!listing && !transaction) || !vehicle) {
    return (
      <ScreenSafeArea style={styles.screen}>
        {showroom}
        <MarketHeader title="Satın Alma" compact onBack={() => router.back()} />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>
            İlan artık satın alınabilir değil.
          </Text>
        </View>
      </ScreenSafeArea>
    );
  }

  const negotiationAccepted = negotiation?.accepted && (negotiation.status === undefined || negotiation.status === 'accepted');
  const price = transaction?.price ?? (negotiationAccepted ? negotiation.price : listing?.price ?? 0);
  const sellerName = transaction?.seller.displayName ?? listing?.seller ?? "";
  const availablePurchaseBalance = readiness?.availableBalance ?? player.balance;
  const insufficient = availablePurchaseBalance < price;
  const galleryFull = readiness?.reason === 'gallery_full' || readiness?.inventory?.full === true;
  const canPurchase = Boolean(!galleryFull && (readiness?.canPurchase || (negotiationAccepted && readiness?.reason === 'insufficient_balance' && !insufficient)));
  const purchaseChecking = readiness === undefined;
  const ownListing =
    !transaction &&
    (listing?.sellerId === player.id || vehicle.currentOwner.id === player.id);
  const showReviewPrompt = Boolean(
    raw &&
      canBuyerReviewSeller(raw, player.id) &&
      !raw.reviewPromptDismissedAt &&
      closedReviewId !== raw.id &&
      transactionReviewed === false,
  );

  const postponeReview = async () => {
    if (!raw || dismissingReview) return;
    setDismissingReview(true);
    try {
      await dismissReviewPrompt({ transactionId: raw.id });
      setClosedReviewId(raw.id);
    } catch (reason) {
      setError(errorMessage(reason, "Değerlendirme daha sonraya bırakılamadı. Lütfen tekrar dene."));
    } finally {
      setDismissingReview(false);
    }
  };

  const confirmPurchase = async () => {
    if (!listing || purchasing || !canPurchase) return;
    setError("");
    setPurchasing(true);
    try {
      if (negotiationAccepted) await purchaseNegotiated({ listingGameId: listing.id });
      else await retryPurchaseOnce(() => purchaseListing({ listingGameId: listing.id }));
      if (!celebration) void acknowledgePurchase({ listingGameId: listing.id }).catch(() => {});
      // Only a confirmed purchase starts the preloaded showroom.
      if (celebration) {
        setShowStamp(true);
        haptics.success();
        sfx.success();
      }
    } catch (reason) {
      haptics.error();
      setError(
        errorMessage(reason, "Satın alma tamamlanamadı. Lütfen tekrar dene."),
      );
    } finally {
      setPurchasing(false);
    }
  };

  if (transaction) {
    return (
      <ScreenSafeArea style={styles.screen}>
        {showroom}
        <MarketHeader title="Satın Alma Tamamlandı" compact onBack={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.successHero}>
            <View style={styles.successIcon}>
              <AppIcon name="verified" size={34} color={colors.success} />
            </View>
            <Text style={styles.successTitle}>Araç artık senin</Text>
            <Text style={styles.successText}>
              {vehicle.brand} {vehicle.model} güvenli şekilde garajına
              aktarıldı.
            </Text>
          </View>
          <View style={{ height: 200 }}>
            <VehiclePhoto
              photoUrls={vehicle.photoUrls}
              label={vehicle.categoryLabel}
              style={{ height: 200 }}
            />
          </View>
          <View style={styles.receipt}>
            <Text style={styles.receiptTitle}>İşlem makbuzu</Text>
            <ReceiptRow label="Araç kimliği" value={vehicle.id} />
            <ReceiptRow label="Satıcı" value={transaction.seller.displayName} />
            <ReceiptRow label="Alıcı" value={transaction.buyer.displayName} />
            <ReceiptRow
              label="Satış tutarı"
              value={formatPrice(transaction.price)}
              accent
            />
            <ReceiptRow
              label="İşlem tarihi"
              value={formatTransactionDate(transaction.completedAt)}
            />
          </View>
          {actual && <View style={styles.receipt}>
            <Text style={styles.receiptTitle}>Gerçek Araç Durumu</Text>
            <ReceiptRow label="Motor" value={`%${actual.enginePercent}`} />
            <ReceiptRow label="Şanzıman" value={`%${actual.transmissionPercent}`} />
            <ReceiptRow label="Gövde" value={`%${actual.bodyPercent}`} />
            <ReceiptRow label="Hasar kaydı" value={actual.damageRecordKnown === false ? 'Bilinmiyor' : formatPrice(actual.damageRecord)} />
            {actual.permanentHistory && <ReceiptRow label="Kalıcı geçmiş" value={permanentHistoryText(actual.permanentHistory)} />}
            <ReceiptRow label="Airbag" value={actual.airbagStatus === 'original' ? 'Orijinal' : actual.airbagStatus === 'deployed' ? 'Açılmış' : 'Onarılmış'} />
            <ReceiptRow label="KM doğrulaması" value={actual.mileageVerified ? 'Doğrulandı' : 'Doğrulanamadı'} />
            <ReceiptRow label="Lokal boyalı parçalar" value={actual.localPaintedParts?.map(part => vehiclePartLabel(part, vehicle.category)).join(", ") || "Yok"} />
            <ReceiptRow label="Boyalı parçalar" value={actual.paintedParts.map(part => vehiclePartLabel(part, vehicle.category)).join(', ') || 'Yok'} />
            <ReceiptRow label="Değişen parçalar" value={actual.replacedParts.map(part => vehiclePartLabel(part, vehicle.category)).join(', ') || 'Yok'} />
          </View>}
          <View style={styles.transferNote}>
            <AppIcon name="shield" size={19} color={colors.brandBlue} />
            <Text style={styles.transferText}>
              İlan kapatıldı, ödeme satıcı hesabına aktarıldı ve sahiplik
              geçmişine yeni işlem eklendi.
            </Text>
          </View>
          {player.stats.purchaseCount <= 1 ? <View style={{ marginTop: spacing.lg, padding: spacing.lg, backgroundColor: '#F6F9FB', borderWidth: 1, borderColor: '#C8DCE6' }}>
            <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '800' }}>İlk aracın garajda. Şimdi ne yapmak istersin?</Text>
            <Text style={{ color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 7 }}>3D stüdyoda fotoğrafını çekip piyasa değerini inceleyebilirsin. Satış ilanı açmak da aracı garajında tutmak da senin seçimin.</Text>
            <ActionButton label="Fotoğrafını çek ve ilana hazırla" icon="car" onPress={() => router.replace('/create')} style={{ marginTop: spacing.md }} />
            <ActionButton label="Garajımda tut" tone="secondary" onPress={() => router.replace('/inventory')} style={{ marginTop: spacing.sm }} />
          </View> : null}
          <ActionButton
            label="Aracı ve Geçmişi Gör"
            accessibilityLabel="Satın alınan aracı gör"
            icon="car"
            onPress={() => router.replace(`/vehicle/${vehicle.id}`)}
            style={styles.successPrimary}
          />
          <View style={styles.successActions}>
            <ActionButton
              label="Profilim"
              icon="settings"
              tone="secondary"
              compact
              onPress={() => router.replace("/(tabs)/profile")}
              style={styles.successSecondary}
            />
          </View>
        </ScrollView>
        <Modal
          visible={isFocused && showReviewPrompt && !showStamp && !purchasing}
          transparent
          animationType="fade"
          onRequestClose={() => void postponeReview()}
        >
          <SafeAreaView style={styles.reviewOverlay} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={styles.reviewModalContent}>
            <View style={styles.reviewCard}>
              <Text style={styles.reviewStars}>★★★★★</Text>
              <Text style={styles.reviewTitle}>Satıcıyı değerlendirmek ister misin?</Text>
              <Text style={styles.reviewText}>
                {transaction.seller.displayName} ile yaptığın işlemi puanlayarak diğer alıcılara yardımcı olabilirsin.
              </Text>
              {error ? <Text style={styles.reviewError}>{error}</Text> : null}
              <View style={styles.reviewActions}>
                <ActionButton
                  label="Sonra Değerlendir"
                  tone="secondary"
                  compact
                  busy={dismissingReview}
                  onPress={() => void postponeReview()}
                  style={styles.reviewAction}
                />
                <ActionButton
                  label="Değerlendir"
                  icon="verified"
                  compact
                  disabled={dismissingReview}
                  onPress={() => {
                    setClosedReviewId(transaction.id);
                    router.replace(`/review/${transaction.id}`);
                  }}
                  style={styles.reviewAction}
                />
              </View>
            </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      </ScreenSafeArea>
    );
  }

  return (
    <ScreenSafeArea style={styles.screen}>
      {showroom}
      <MarketHeader
        title="Satın Alma Onayı"
        compact
        onBack={() => router.back()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <VehiclePhoto
          photoUrls={listing?.photoUrls ?? vehicle.photoUrls}
          label={vehicle.categoryLabel}
        />
        <View style={styles.vehicleCard}>
          <Text style={styles.vehicleId}>{vehicle.id}</Text>
          <Text style={styles.vehicleTitle}>
            {vehicle.brand} {vehicle.model} {vehicle.trim}
          </Text>
          <Text style={styles.vehicleMeta}>
            {vehicle.year} · {formatMileage(vehicle.mileage)} · {vehicle.fuel} ·{" "}
            {vehicle.transmission}
          </Text>
        </View>
        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>SATIŞ FİYATI</Text>
          <Text style={styles.summaryPrice}>{formatPrice(price)}</Text>
          <ReceiptRow label="Satıcı" value={sellerName} />
          <ReceiptRow
            label="Mevcut bakiye"
            value={formatPrice(availablePurchaseBalance)}
          />
          <ReceiptRow
            label="İşlem sonrası bakiye"
            value={formatPrice(Math.max(0, availablePurchaseBalance - price))}
            accent
          />
        </View>
        {listing?.kind === 'emergency' ? <View style={{ marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E5D29A', backgroundColor: '#FFFAED' }}>
          <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '800' }}>Tek turluk sistem pazarlığı</Text>
          <Text style={{ color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 5 }}>Bu fırsatta bir kez indirim isteyebilirsin. Kabul garanti değil; araç bu sırada başka oyuncuya satılabilir.</Text>
          {negotiation === undefined ? <Text style={{ color: colors.muted, marginTop: 8 }}>Teklif durumu yükleniyor…</Text>
            : negotiation ? <Text style={{ color: negotiation.status === 'pending' ? colors.ink : negotiationAccepted ? colors.success : colors.danger, fontWeight: '700', marginTop: 10 }}>
              {negotiation.status === 'pending'
                ? `Pazarlık sürüyor · ${Math.max(0, Math.ceil(((negotiation.resolvesAt ?? now) - now) / 1000))} sn`
                : negotiation.status === 'unavailable'
                  ? 'İlan pazarlık sırasında kapandı veya satıldı.'
                  : negotiationAccepted
                    ? `Kabul edildi: ${formatPrice(negotiation.price)}`
                    : 'İstek kabul edilmedi; ilan fiyatından satın alabilirsin.'}
            </Text> : <View style={{ flexDirection: 'row', gap: 8, marginTop: 11 }}>
              {currentNegotiationChoices.map((risk) => <Pressable key={risk} accessibilityRole="button"
                disabled={negotiating || purchasing || now + (negotiationChoices[risk].maxSeconds + 1) * 1000 >= (listing.emergencyEndsAt ?? 0)} onPress={() => {
                setNegotiating(true); setError('');
                void negotiate({ listingGameId: listing.id, risk })
                  .catch((reason) => setError(errorMessage(reason, 'Pazarlık tamamlanamadı.')))
                  .finally(() => setNegotiating(false));
              }} style={{ flex: 1, padding: 10, alignItems: 'center', backgroundColor: risk === 'five' ? colors.brandBlue : '#7B5B22', opacity: negotiating || now + (negotiationChoices[risk].maxSeconds + 1) * 1000 >= (listing.emergencyEndsAt ?? 0) ? 0.5 : 1 }}>
                <Text style={{ color: colors.surface, fontWeight: '800', fontSize: 11 }}>%{negotiationChoices[risk].percent} iste</Text>
              </Pressable>)}</View>}
          {!negotiation && negotiation !== undefined && now + 9_000 >= (listing.emergencyEndsAt ?? 0)
            ? <Text style={{ color: colors.muted, marginTop: 8, fontSize: 11 }}>Pazarlık için yeterli süre kalmadı.</Text> : null}
        </View> : null}
        <View
          style={[
            styles.inspectionState,
            inspectionDone
              ? styles.inspectionSuccess
              : styles.inspectionWarning,
          ]}
        >
          <AppIcon
            name={inspectionDone ? "verified" : "warning"}
            size={20}
            color={inspectionDone ? colors.success : colors.primaryDark}
          />
          <View style={styles.inspectionCopy}>
            <Text style={styles.inspectionTitle}>
              {inspectionDone
                ? "Ekspertiz raporu alındı"
                : "Ekspertiz raporu alınmadı"}
            </Text>
            <Text style={styles.inspectionText}>
              {listing?.kind === "emergency" ? "Beyan garanti değildir. İstersen süre dolmadan ekspertiz yaptırabilirsin. Rezervasyon yapılmaz; ilk başarılı işlem aracı alır." : inspectionDone
                ? "Gerçek kondisyon raporunu inceleyerek satın alma yapıyorsun."
                : "Aracın gerçek kondisyonunu görmeden satın alma yapabilirsin; risk sana aittir."}
            </Text>
          </View>
        </View>
        <View style={styles.legal}>
          <AppIcon name="lock" size={18} color={colors.brandBlue} />
          <Text style={styles.legalText}>
            Onay sonrasında ücret bakiyenden düşer, araç garajına aktarılır ve
            ilan geri alınamaz biçimde kapanır.
          </Text>
        </View>
        {galleryFull && readiness.inventory ? (
          <View style={styles.capacityWarning}>
            <View style={styles.capacityHeader}>
              <AppIcon name="warning" size={20} color={colors.danger} />
              <View style={styles.capacityCopy}>
                <Text style={styles.capacityTitle}>Garajın dolu</Text>
                <Text style={styles.capacityText}>
                  {readiness.inventory.used}/{readiness.inventory.limit} araçlık kapasiten dolu. Bu aracı almak için garajında yer açmalısın.
                </Text>
              </View>
            </View>
            <View style={styles.capacityActions}>
              <Pressable accessibilityRole="button" onPress={() => router.push('/inventory')} style={styles.capacityPrimary}>
                <Text style={styles.capacityPrimaryText}>GARAJIMDA YER AÇ</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => router.push(player.gallery ? '/gallery/dashboard?focus=inventory' : '/gallery/dashboard')} style={styles.capacitySecondary}>
                <Text style={styles.capacitySecondaryText}>{player.gallery ? 'DEPOYU GELİŞTİR' : 'KAPASİTEYİ GÖR'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <View style={styles.actionRow}>
          {inspectionDone && (
            <ActionButton
              accessibilityLabel="Ekspertiz raporunu gör"
              label="Raporu Gör"
              icon="document"
              tone="secondary"
              onPress={() => setReportModalVisible(true)}
              style={styles.actionButtonHalf}
            />
          )}
          <ActionButton
            accessibilityLabel="Satın almayı onayla"
            label={
              ownListing
                ? "Kendinden Alamazsın"
                : galleryFull
                  ? "Galeri Envanteri Dolu"
                : insufficient
                  ? "Bakiye Yetersiz"
                  : purchaseChecking
                    ? "Satın Alma Kontrol Ediliyor"
                  : `${formatPrice(price)} · Satın Al`
            }
            icon="lock"
            disabled={purchaseChecking || !canPurchase || insufficient || ownListing || galleryFull}
            busy={purchasing}
            onPress={confirmPurchase}
            style={inspectionDone ? styles.actionButtonHalf : styles.actionButtonFull}
          />
        </View>

        <Text style={styles.rewardText}>Başarılı satın alma: +100 XP</Text>
      </ScrollView>

      {/* Rapor Modalı */}
      {inspectionDone && listing && (
        <Modal
          visible={reportModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setReportModalVisible(false)}
        >
          <SafeAreaView style={styles.modalContainer}>
            <MarketHeader
              title="Ekspertiz Raporu"
              compact
              onBack={() => setReportModalVisible(false)}
            />
            <ScrollView contentContainerStyle={styles.modalContent}>
              <InspectionComparison
                declaration={listing.sellerDeclaration}
                condition={myReports.find((r) => r.listingId === id)!.condition}
                listingMileage={listing.mileage}
                category={listing.conditionCategory ?? listing.category}
              />
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </ScreenSafeArea>
  );
}

function ReceiptRow({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptLabel}>{label}</Text>
      <Text style={[styles.receiptValue, accent && styles.receiptAccent]}>
        {value}
      </Text>
    </View>
  );
}

const formatTransactionDate = (value: string) =>
  formatDateTime(new Date(value).getTime());

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  vehicleCard: {
    padding: spacing.lg,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  vehicleId: {
    color: colors.brandBlue,
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  vehicleTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "700",
    marginTop: 6,
  },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 5 },
  summary: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  summaryLabel: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  summaryPrice: {
    color: colors.brandBlue,
    fontSize: 26,
    fontWeight: "800",
    marginTop: 5,
    marginBottom: spacing.md,
  },
  receiptRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#ECECEC",
  },
  receiptLabel: { color: colors.muted, fontSize: 9 },
  receiptValue: {
    maxWidth: "62%",
    color: colors.text,
    fontSize: 9,
    fontWeight: "700",
    textAlign: "right",
  },
  receiptAccent: { color: colors.brandBlue, fontSize: 11 },
  inspectionState: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
  },
  inspectionSuccess: {
    borderColor: "#B8DCCC",
    backgroundColor: colors.successSoft,
  },
  inspectionWarning: { borderColor: "#E8D88B", backgroundColor: "#FFF9E2" },
  inspectionCopy: { flex: 1 },
  inspectionTitle: { color: colors.text, fontSize: 10, fontWeight: "700" },
  inspectionText: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 13,
    marginTop: 3,
  },
  legal: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  legalText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  capacityWarning: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#F0AAAA',
    backgroundColor: '#FFF4F4',
  },
  capacityHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  capacityCopy: { flex: 1 },
  capacityTitle: { color: colors.danger, fontSize: 11, fontWeight: '900' },
  capacityText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 4 },
  capacityActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  capacityPrimary: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, backgroundColor: colors.brandBlue },
  capacityPrimaryText: { color: colors.surface, fontSize: 8, fontWeight: '900', textAlign: 'center' },
  capacitySecondary: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  capacitySecondaryText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', textAlign: 'center' },
  errorBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E8BABA",
    backgroundColor: "#FFF5F5",
  },
  errorText: { color: colors.danger, fontSize: 9 },
  actionRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  actionButtonHalf: { flex: 1 },
  actionButtonFull: { width: "100%", marginTop: spacing.lg },
  rewardText: {
    color: colors.success,
    fontSize: 8,
    fontWeight: "600",
    textAlign: "center",
    marginTop: spacing.sm,
  },
  successHero: {
    alignItems: "center",
    padding: spacing.xxl,
    borderTopWidth: 3,
    borderTopColor: colors.success,
    backgroundColor: colors.surface,
  },
  successIcon: {
    width: 60,
    height: 60,
    borderWidth: 1,
    borderColor: "#A7D4C2",
    backgroundColor: colors.successSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: "800",
    marginTop: spacing.md,
  },
  successText: {
    color: colors.muted,
    fontSize: 10,
    textAlign: "center",
    marginTop: 5,
  },
  receipt: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    backgroundColor: colors.surface,
  },
  receiptTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  transferNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  transferText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  successPrimary: { marginTop: spacing.lg },
  successActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  successSecondary: { flex: 1 },
  reviewOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  reviewModalContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  reviewCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
  },
  reviewStars: { color: "#C99D00", fontSize: 15, letterSpacing: 2 },
  reviewTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "800",
    marginTop: spacing.sm,
  },
  reviewText: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 8 },
  reviewError: { color: colors.danger, fontSize: 9, marginTop: spacing.sm },
  reviewActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  reviewAction: { flex: 1 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  modalContainer: { flex: 1, backgroundColor: colors.background },
  modalContent: { padding: spacing.lg, paddingBottom: spacing.xxxl },
});
import { permanentHistoryText } from '@/shared/vehicleHistory';
