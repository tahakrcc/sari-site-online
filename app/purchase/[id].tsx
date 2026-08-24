import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, Modal } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { InspectionComparison } from "@/components/vehicle/InspectionComparison";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import { colors, spacing } from "@/constants/theme";
import { formatMileage, formatPrice } from "@/data/mock";
import { formatDateTime } from "@/lib/dateTime";
import {
  useMyReports,
  useMyPurchaseForListing,
  usePurchaseMutations,
  useAdminMutations,
} from "@/hooks/api";
import { useListingById, useVehicleById } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";

export default function PurchaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const listing = useListingById(id);
  const raw = useMyPurchaseForListing(id);
  const { purchaseListing } = usePurchaseMutations();
  const { forceRemoveListing } = useAdminMutations();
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
  const vehicle = useVehicleById(transaction?.vehicleId ?? listing?.vehicleId);
  const myReports = useMyReports();
  const inspectionDone = myReports.some((report) => report.listingId === id);
  const [error, setError] = useState("");
  const [purchasing, setPurchasing] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  if ((!listing && !transaction) || !vehicle) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Satın Alma" compact onBack={() => router.back()} />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>
            İlan artık satın alınabilir değil.
          </Text>
        </View>
      </View>
    );
  }

  const price = transaction?.price ?? listing?.price ?? 0;
  const sellerName = transaction?.seller.displayName ?? listing?.seller ?? "";
  const insufficient = player.balance < price;
  const ownListing =
    !transaction &&
    (listing?.sellerId === player.id || vehicle.currentOwner.id === player.id);

  const confirmPurchase = async () => {
    if (!listing || purchasing) return;
    setError("");
    setPurchasing(true);
    try {
      await purchaseListing({ listingGameId: listing.id });
      haptics.success();
      sfx.success();
    } catch (reason) {
      haptics.error();
      setError(
        reason instanceof Error ? reason.message : "Satın alma tamamlanamadı.",
      );
    } finally {
      setPurchasing(false);
    }
  };

  if (transaction) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Satın Alma Tamamlandı" compact />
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
          <View style={styles.transferNote}>
            <AppIcon name="shield" size={19} color={colors.brandBlue} />
            <Text style={styles.transferText}>
              İlan kapatıldı, ödeme satıcı hesabına aktarıldı ve sahiplik
              geçmişine yeni işlem eklendi.
            </Text>
          </View>
          {transaction.seller.type === "player" && (
            <Pressable
              accessibilityLabel="Satıcıyı değerlendir"
              onPress={() => router.push(`/review/${transaction.id}`)}
              style={styles.reviewButton}
            >
              <Text style={styles.reviewStars}>★★★★★</Text>
              <Text style={styles.reviewButtonText}>Satıcıyı Değerlendir</Text>
              <AppIcon name="right" size={14} color={colors.brandBlue} />
            </Pressable>
          )}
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
      </View>
    );
  }

  return (
    <View style={styles.screen}>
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
            value={formatPrice(player.balance)}
          />
          <ReceiptRow
            label="İşlem sonrası bakiye"
            value={formatPrice(Math.max(0, player.balance - price))}
            accent
          />
        </View>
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
              {inspectionDone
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
                : insufficient
                  ? "Bakiye Yetersiz"
                  : `${formatPrice(price)} · Satın Al`
            }
            icon="lock"
            disabled={insufficient || ownListing}
            busy={purchasing}
            onPress={confirmPurchase}
            style={inspectionDone ? styles.actionButtonHalf : styles.actionButtonFull}
          />
        </View>

        {player.role !== 'player' && (
          <View style={{ marginTop: spacing.lg }}>
            <ActionButton
              accessibilityLabel="İlanı Sil (Admin)"
              label="İlanı Sil (Admin)"
              icon="close"
              tone="danger"
              onPress={async () => {
                if (listing) {
                  await forceRemoveListing({ gameId: listing.id });
                  router.back();
                }
              }}
            />
          </View>
        )}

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
          <View style={styles.modalContainer}>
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
          </View>
        </Modal>
      )}
    </View>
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
  reviewButton: {
    height: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
  },
  reviewStars: { color: "#C99D00", fontSize: 11, letterSpacing: 1 },
  reviewButtonText: {
    flex: 1,
    color: colors.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  modalContainer: { flex: 1, backgroundColor: colors.background },
  modalContent: { padding: spacing.lg, paddingBottom: spacing.xxxl },
});
