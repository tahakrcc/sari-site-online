import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { Vehicle3DModal } from "@/components/3d/Vehicle3DModal";
import { colors, spacing } from "@/constants/theme";
import {
  auctionDisplayStatus,
  formatAuctionCountdown,
  highestAuctionBid,
  minimumNextBid,
  reservedAuctionBalance,
} from "@/data/auctions";
import { formatPrice } from "@/data/mock";
import { useVehicleById } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { useAuctionMutations, useAuctions, useAuction } from "@/hooks/api";
import { logBackgroundError } from "@/lib/errors";

export default function AuctionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const auction = useAuction(id);
  const { placeBid, settle } = useAuctionMutations();
  const player = usePlayerStore((state) => state.player);
  const allAuctions = useAuctions();
  const vehicle = useVehicleById(auction?.vehicleId);
  const [now, setNow] = useState(Date.now());
  const settleRequested = useRef(false);
  const minimumBid = auction ? minimumNextBid(auction) : 0;
  const [amount, setAmount] = useState(minimumBid ? String(minimumBid) : "");
  const [error, setError] = useState("");
  const [bidBusy, setBidBusy] = useState(false);
  const [show3D, setShow3D] = useState(false);

  useEffect(() => {
    const tick = () => {
      const current = Date.now();
      setNow(current);
      // Süre dolduysa sunucuda sonuçlandırmayı bir kez tetikle (cron da yakalar).
      if (
        auction &&
        auction.status !== "ended" &&
        current >= Date.parse(auction.endsAt) &&
        !settleRequested.current
      ) {
        settleRequested.current = true;
        settle({ gameId: auction.id }).catch((error) => {
          settleRequested.current = false;
          logBackgroundError("auction-settle", error);
        });
      }
    };
    tick();
    const timer = setInterval(tick, 1_000);
    return () => clearInterval(timer);
  }, [auction, settle]);

  useEffect(() => {
    if (minimumBid) setAmount(String(minimumBid));
  }, [minimumBid]);

  if (!auction || !vehicle)
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="Açık Artırma"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>Açık artırma bulunamadı.</Text>
        </View>
      </View>
    );
  const status = auctionDisplayStatus(auction, now);
  const highest = highestAuctionBid(auction);
  const ownHighest = highest?.bidder.id === player.id;
  const availableBalance = Math.max(
    0,
    player.balance -
      reservedAuctionBalance(allAuctions, player.id, auction.id, now),
  );

  const submitBid = async () => {
    if (bidBusy) return;
    setError("");
    setBidBusy(true);
    try {
      await placeBid({ gameId: auction.id, amount: Number(amount) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Teklif verilemedi.");
    } finally {
      setBidBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader
        title="Canlı Açık Artırma"
        compact
        onBack={() => router.back()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero3d}>
          <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} />
          <Pressable accessibilityLabel="Aracı 3D görüntüle" onPress={() => setShow3D(true)} style={styles.view3dButton}>
            <AppIcon name="car" size={14} color={colors.surface} />
            <Text style={styles.view3dText}>3D GÖR</Text>
          </Pressable>
        </View>
        <View style={styles.identity}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>
              {vehicle.brand} {vehicle.model}
              {vehicle.specialName ? ` ${vehicle.specialName}` : ""}
            </Text>
            <Text style={styles.serial}>{vehicle.serialNumber ?? "ÖZEL"}</Text>
          </View>
          <Text style={styles.meta}>
            {vehicle.year} · {vehicle.trim} · {vehicle.id}
          </Text>
        </View>
        <View
          style={[
            styles.countdown,
            status === "ended" && styles.countdownEnded,
          ]}
        >
          <Text style={styles.countdownLabel}>
            {status === "active"
              ? "BİTİŞE KALAN"
              : status === "scheduled"
                ? "BAŞLAMASINA KALAN"
                : "AÇIK ARTIRMA SONUCU"}
          </Text>
          <Text style={styles.countdownValue}>
            {status === "active"
              ? formatAuctionCountdown(auction.endsAt, now)
              : status === "scheduled"
                ? formatAuctionCountdown(auction.startsAt, now)
                : auction.winner
                  ? `${auction.winner.displayName} kazandı`
                  : "Teklif verilmedi"}
          </Text>
        </View>
        <View style={styles.priceCard}>
          <Text style={styles.priceLabel}>
            {highest ? "EN YÜKSEK TEKLİF" : "BAŞLANGIÇ FİYATI"}
          </Text>
          <Text style={styles.price}>
            {formatPrice(highest?.amount ?? auction.startingPrice)}
          </Text>
          {highest && (
            <Text style={[styles.leader, ownHighest && styles.ownLeader]}>
              {ownHighest
                ? "En yüksek teklif sende"
                : `${highest.bidder.displayName} önde`}
            </Text>
          )}
          <View style={styles.ruleRow}>
            <Text style={styles.ruleLabel}>Minimum artış</Text>
            <Text style={styles.ruleValue}>
              {formatPrice(auction.minimumIncrement)}
            </Text>
          </View>
          <View style={styles.ruleRow}>
            <Text style={styles.ruleLabel}>Teklif sayısı</Text>
            <Text style={styles.ruleValue}>{auction.bids.length}</Text>
          </View>
        </View>
        {status === "active" && auction.seller.id !== player.id && (
          <View style={styles.bidCard}>
            <Text style={styles.bidLabel}>YENİ TEKLİFİN</Text>
            <TextInput
              editable={!bidBusy}
              accessibilityLabel="Açık artırma teklif tutarı"
              value={amount}
              onChangeText={(value) => setAmount(value.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              style={styles.input}
            />
            <Text style={styles.minimum}>
              En az {formatPrice(minimumBid)} · Kullanılabilir{" "}
              {formatPrice(availableBalance)}
            </Text>
            <ActionButton
              accessibilityLabel="Açık artırma teklifini gönder"
              label="Teklif Ver"
              icon="rare"
              busy={bidBusy}
              onPress={submitBid}
              style={styles.primaryButton}
            />
          </View>
        )}
        {status === "scheduled" && (
          <View style={styles.notice}>
            <AppIcon name="bell" size={18} color={colors.brandBlue} />
            <Text style={styles.noticeText}>
              Teklif ekranı başlangıç zamanı geldiğinde otomatik açılır.
            </Text>
          </View>
        )}
        {status === "ended" && auction.winner?.id === player.id && (
          <View style={styles.winner}>
            <AppIcon name="verified" size={24} color={colors.success} />
            <View style={styles.winnerCopy}>
              <Text style={styles.winnerTitle}>Açık artırmayı kazandın</Text>
              <Text style={styles.winnerText}>
                Araç garajına aktarıldı ve +300 açık artırma XP’si işlendi.
              </Text>
            </View>
          </View>
        )}
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <Text style={styles.sectionTitle}>Teklif Geçmişi</Text>
        <View style={styles.history}>
          {auction.bids.map((bid, index) => (
            <View
              key={bid.id}
              style={[styles.bidRow, index > 0 && styles.bidBorder]}
            >
              <View style={styles.bidderAvatar}>
                <Text style={styles.bidderInitials}>
                  {bid.bidder.displayName
                    .slice(0, 2)
                    .toLocaleUpperCase(runtimeLocaleTag())}
                </Text>
              </View>
              <View style={styles.bidderCopy}>
                <Text style={styles.bidderName}>{bid.bidder.displayName}</Text>
                <Text style={styles.bidTime}>
                  {formatBidDate(bid.placedAt)}
                </Text>
              </View>
              <Text style={styles.bidAmount}>{formatPrice(bid.amount)}</Text>
            </View>
          ))}
          {auction.bids.length === 0 && (
            <View style={styles.emptyBids}>
              <Text style={styles.emptyText}>Henüz teklif verilmedi.</Text>
            </View>
          )}
        </View>
      </ScrollView>
      <Vehicle3DModal visible={show3D} onClose={() => setShow3D(false)} brand={vehicle.brand} model={vehicle.model} model3dSlug={vehicle.model3d} />
    </View>
  );
}

const formatBidDate = (value: string) =>
  new Intl.DateTimeFormat(runtimeLocaleTag(), {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxxl },
  hero3d: { height: 240, backgroundColor: "#E9EBEE", position: "relative" },
  view3dButton: { position: "absolute", right: 12, bottom: 12, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, height: 34, backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 4 },
  view3dText: { color: colors.surface, fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
  identity: {
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  titleRow: { flexDirection: "row", alignItems: "center" },
  title: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: "900" },
  serial: {
    color: colors.primaryDark,
    fontSize: 9,
    fontWeight: "900",
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: "#FFF9E2",
  },
  meta: { color: colors.muted, fontSize: 9, marginTop: 5 },
  countdown: {
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: "#25202B",
  },
  countdownEnded: { backgroundColor: colors.brandBlueDark },
  countdownLabel: {
    color: "#D8CFDF",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  countdownValue: {
    color: colors.surface,
    fontSize: 24,
    fontWeight: "900",
    marginTop: 5,
    fontVariant: ["tabular-nums"],
  },
  priceCard: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  priceLabel: { color: colors.muted, fontSize: 8, fontWeight: "800" },
  price: {
    color: colors.brandBlue,
    fontSize: 27,
    fontWeight: "900",
    marginTop: 4,
  },
  leader: { color: colors.muted, fontSize: 9, marginTop: 4 },
  ownLeader: { color: colors.success, fontWeight: "700" },
  ruleRow: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ruleLabel: { color: colors.muted, fontSize: 9 },
  ruleValue: { color: colors.text, fontSize: 9, fontWeight: "700" },
  bidCard: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  bidLabel: { color: colors.muted, fontSize: 8, fontWeight: "800" },
  input: {
    height: 48,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 17,
    fontWeight: "800",
  },
  minimum: { color: colors.muted, fontSize: 8, marginTop: 5 },
  primaryButton: {
    height: 48,
    marginTop: spacing.md,
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    margin: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9 },
  winner: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: "#A7D4C2",
    backgroundColor: colors.successSoft,
  },
  winnerCopy: { flex: 1, marginLeft: spacing.md },
  winnerTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  winnerText: { color: colors.muted, fontSize: 8, marginTop: 4 },
  error: {
    margin: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E8BABA",
    backgroundColor: "#FFF5F5",
  },
  errorText: { color: colors.danger, fontSize: 9 },
  sectionTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "800",
    margin: spacing.lg,
    marginBottom: spacing.sm,
  },
  history: {
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  bidRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
  },
  bidBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  bidderAvatar: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  bidderInitials: { color: colors.brandBlue, fontSize: 8, fontWeight: "800" },
  bidderCopy: { flex: 1, marginLeft: spacing.md },
  bidderName: { color: colors.text, fontSize: 9, fontWeight: "700" },
  bidTime: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  bidAmount: { color: colors.brandBlue, fontSize: 11, fontWeight: "900" },
  emptyBids: { minHeight: 60, alignItems: "center", justifyContent: "center" },
  emptyText: { color: colors.muted, fontSize: 9 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
});
