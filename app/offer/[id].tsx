import { runtimeLocaleTag } from "@/lib/runtimeLocale";
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';

import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { colors, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { useOfferMutations, useOffersForListing } from "@/hooks/api";
import { useListingById, useVehicleById } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { VehicleOffer } from "@/types/offer";

export default function OfferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const listing = useListingById(id);
  const player = usePlayerStore((state) => state.player);
  const relatedOffers = useOffersForListing(id);
  const { submitOffer, respondToOffer } = useOfferMutations();
  const vehicle = useVehicleById(
    listing?.vehicleId ?? relatedOffers[0]?.vehicleId,
  );
  const isSeller =
    listing?.sellerId === player.id ||
    relatedOffers.some((offer) => offer.sellerId === player.id);
  const ownOffer = relatedOffers.find((offer) => offer.buyerId === player.id);
  const askingPrice = listing?.price ?? relatedOffers[0]?.askingPrice ?? 0;
  const [amount, setAmount] = useState(
    Math.round((askingPrice * 0.94) / 1000) * 1000,
  );
  const [counterInputs, setCounterInputs] = useState<Record<string, string>>(
    {},
  );
  const [error, setError] = useState("");
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const incomingOffers = useMemo(
    () =>
      relatedOffers
        .filter((offer) => offer.sellerId === player.id)
        .sort((a, b) => b.amount - a.amount),
    [player.id, relatedOffers],
  );

  if (!vehicle || (!listing && relatedOffers.length === 0)) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Teklif" compact onBack={() => router.back()} />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>
            Teklif veya ilan kaydı bulunamadı.
          </Text>
        </View>
      </View>
    );
  }

  const sendOffer = async () => {
    if (busyOfferId) return;
    setError("");
    setBusyOfferId("new");
    try {
      await submitOffer({ listingGameId: id, amount });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Teklif gönderilemedi.",
      );
    } finally {
      setBusyOfferId(null);
    }
  };

  const respond = async (
    offer: VehicleOffer,
    action: "accept" | "reject" | "counter" | "accept_counter",
  ) => {
    if (busyOfferId) return;
    setError("");
    setBusyOfferId(offer.id);
    const suggested =
      Math.round((offer.amount + offer.askingPrice) / 2 / 1000) * 1000;
    const counter = Number(counterInputs[offer.id] ?? suggested);
    try {
      await respondToOffer({
        offerId: offer.id as any,
        action,
        counterAmount: action === "counter" ? counter : undefined,
      });
      if (action === "accept" || action === "accept_counter") { haptics.success(); sfx.success(); }
      else haptics.tap();
    } catch (reason) {
      haptics.error();
      setError(
        reason instanceof Error
          ? reason.message
          : "Teklif işlemi tamamlanamadı.",
      );
    } finally {
      setBusyOfferId(null);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader
        title={isSeller ? "Gelen Teklifler" : "Fiyat Teklifi"}
        compact
        onBack={() => router.back()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.vehicleCard}>
          <View style={styles.vehicleIcon}>
            <AppIcon name="car" size={23} color={colors.brandBlue} />
          </View>
          <View style={styles.vehicleCopy}>
            <Text style={styles.vehicleTitle}>
              {vehicle.brand} {vehicle.model} {vehicle.trim}
            </Text>
            <Text style={styles.vehicleMeta}>{vehicle.id}</Text>
          </View>
          <View style={styles.asking}>
            <Text style={styles.askingLabel}>İLAN</Text>
            <Text style={styles.askingPrice}>{formatPrice(askingPrice)}</Text>
          </View>
        </View>

        {isSeller ? (
          <>
            <View style={styles.notice}>
              <AppIcon name="shield" size={18} color={colors.brandBlue} />
              <Text style={styles.noticeText}>
                Teklifi kabul ettiğinde araç alıcıya geçer, ilan kapanır ve
                ödeme hesabına aktarılır.
              </Text>
            </View>
            {incomingOffers.map((offer) => (
              <SellerOfferCard
                key={offer.id}
                offer={offer}
                disabled={busyOfferId !== null}
                counterValue={counterInputs[offer.id]}
                onCounterChange={(value) =>
                  setCounterInputs((state) => ({
                    ...state,
                    [offer.id]: value.replace(/[^0-9]/g, ""),
                  }))
                }
                onRespond={(action) => respond(offer, action)}
              />
            ))}
          </>
        ) : ownOffer ? (
          <BuyerOfferCard
            offer={ownOffer}
            disabled={busyOfferId !== null}
            onAcceptCounter={() => respond(ownOffer, "accept_counter")}
            onReject={() => respond(ownOffer, "reject")}
          />
        ) : (
          <>
            <View style={styles.offerBox}>
              <Text style={styles.label}>TEKLİFİN</Text>
              <TextInput
                accessibilityLabel="Teklif tutarı"
                value={amount ? String(amount) : ""}
                onChangeText={(value) =>
                  setAmount(Number(value.replace(/[^0-9]/g, "")))
                }
                keyboardType="number-pad"
                style={styles.input}
              />
              <Text style={styles.offerPreview}>
                {formatPrice(amount || 0)}
              </Text>
              <View style={styles.quickAmounts}>
                {[0.9, 0.95, 0.98].map((ratio) => {
                  const value = Math.round((askingPrice * ratio) / 1000) * 1000;
                  return (
                    <Pressable
                      key={ratio}
                      onPress={() => setAmount(value)}
                      style={styles.quickChip}
                    >
                      <Text style={styles.quickText}>
                        %{Math.round(ratio * 100)} · {formatPrice(value)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={styles.notice}>
              <AppIcon name="lock" size={18} color={colors.brandBlue} />
              <Text style={styles.noticeText}>
                Teklif gönderilince satıcı kabul edebilir, reddedebilir veya
                farklı bir karşı teklif sunabilir.
              </Text>
            </View>
            <ActionButton
              accessibilityLabel="Teklifi gönder"
              label="Teklifi Gönder"
              icon="document"
              busy={busyOfferId === "new"}
              disabled={busyOfferId !== null && busyOfferId !== "new"}
              onPress={sendOffer}
              style={styles.primaryButton}
            />
          </>
        )}
        {error ? (
          <View style={styles.error}>
            <AppIcon name="warning" size={17} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SellerOfferCard({
  offer,
  disabled,
  counterValue,
  onCounterChange,
  onRespond,
}: {
  offer: VehicleOffer;
  disabled: boolean;
  counterValue?: string;
  onCounterChange: (value: string) => void;
  onRespond: (action: "accept" | "reject" | "counter") => void;
}) {
  const suggested =
    Math.round((offer.amount + offer.askingPrice) / 2 / 1000) * 1000;
  const actionable = offer.status === "pending";
  return (
    <View
      style={[
        styles.offerCard,
        offer.status === "accepted" && styles.acceptedCard,
      ]}
    >
      <View style={styles.offerTop}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {offer.buyerName.slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}
          </Text>
        </View>
        <View style={styles.offerIdentity}>
          <Text style={styles.offerName}>{offer.buyerName}</Text>
          <Text style={styles.offerTime}>
            {formatOfferDate(offer.updatedAt)}
          </Text>
        </View>
        <StatusBadge status={offer.status} />
      </View>
      <View style={styles.amountRow}>
        <Text style={styles.amountLabel}>GELEN TEKLİF</Text>
        <Text style={styles.amountValue}>{formatPrice(offer.amount)}</Text>
      </View>
      {offer.counterAmount ? (
        <View style={styles.counterResult}>
          <Text style={styles.counterResultLabel}>Karşı teklifin</Text>
          <Text style={styles.counterResultValue}>
            {formatPrice(offer.counterAmount)}
          </Text>
        </View>
      ) : null}
      {actionable && (
        <>
          <Text style={styles.counterLabel}>KARŞI TEKLİF</Text>
          <TextInput
            editable={!disabled}
            accessibilityLabel={`${offer.buyerName} karşı teklif`}
            value={counterValue ?? String(suggested)}
            onChangeText={onCounterChange}
            keyboardType="number-pad"
            style={styles.counterInput}
          />
          <View style={[styles.actions, disabled && styles.actionsDisabled]}>
            <Pressable
              disabled={disabled}
              accessibilityLabel={`${offer.buyerName} teklifini reddet`}
              onPress={() => onRespond("reject")}
              style={styles.rejectButton}
            >
              <Text style={styles.rejectText}>Reddet</Text>
            </Pressable>
            <Pressable
              disabled={disabled}
              accessibilityLabel={`${offer.buyerName} karşı teklif gönder`}
              onPress={() => onRespond("counter")}
              style={styles.counterButton}
            >
              <Text style={styles.counterText}>Karşı Teklif</Text>
            </Pressable>
            <Pressable
              disabled={disabled}
              accessibilityLabel={`${offer.buyerName} teklifini kabul et`}
              onPress={() => onRespond("accept")}
              style={styles.acceptButton}
            >
              <Text style={styles.acceptText}>Kabul Et</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function BuyerOfferCard({
  offer,
  disabled,
  onAcceptCounter,
  onReject,
}: {
  offer: VehicleOffer;
  disabled: boolean;
  onAcceptCounter: () => void;
  onReject: () => void;
}) {
  return (
    <View style={styles.offerCard}>
      <View style={styles.offerTop}>
        <Text style={styles.offerName}>Teklif süreci</Text>
        <StatusBadge status={offer.status} />
      </View>
      <View style={styles.amountRow}>
        <Text style={styles.amountLabel}>TEKLİFİN</Text>
        <Text style={styles.amountValue}>{formatPrice(offer.amount)}</Text>
      </View>
      {offer.counterAmount ? (
        <View style={styles.counterHero}>
          <Text style={styles.counterHeroLabel}>SATICININ KARŞI TEKLİFİ</Text>
          <Text style={styles.counterHeroValue}>
            {formatPrice(offer.counterAmount)}
          </Text>
        </View>
      ) : null}
      <View style={styles.timeline}>
        {offer.events.map((event) => (
          <View key={event.id} style={styles.event}>
            <View style={styles.eventDot} />
            <View>
              <Text style={styles.eventText}>
                {eventLabel(event.type, event.actorName)}
              </Text>
              {event.amount ? (
                <Text style={styles.eventAmount}>
                  {formatPrice(event.amount)}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
      {offer.status === "countered" && (
        <View style={[styles.actions, disabled && styles.actionsDisabled]}>
          <Pressable
            disabled={disabled}
            accessibilityLabel="Karşı teklifi reddet"
            onPress={onReject}
            style={styles.rejectButton}
          >
            <Text style={styles.rejectText}>Reddet</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            accessibilityLabel="Karşı teklifi kabul et"
            onPress={onAcceptCounter}
            style={styles.acceptButton}
          >
            <Text style={styles.acceptText}>Karşı Teklifi Kabul Et</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function StatusBadge({ status }: { status: VehicleOffer["status"] }) {
  const meta = {
    pending: ["BEKLİYOR", "#8A6B00"],
    countered: ["KARŞI TEKLİF", colors.brandBlue],
    accepted: ["KABUL EDİLDİ", colors.success],
    rejected: ["REDDEDİLDİ", colors.danger],
  }[status];
  return (
    <View style={styles.status}>
      <Text style={[styles.statusText, { color: meta[1] }]}>{meta[0]}</Text>
    </View>
  );
}

const eventLabel = (
  type: VehicleOffer["events"][number]["type"],
  actor: string,
) =>
  ({
    offer: `${actor} teklif gönderdi`,
    counter: `${actor} karşı teklif verdi`,
    accepted: `${actor} kabul etti`,
    rejected: `${actor} reddetti`,
  })[type];
const formatOfferDate = (value: string) =>
  new Intl.DateTimeFormat(runtimeLocaleTag(), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  vehicleCard: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  vehicleIcon: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
    alignItems: "center",
    justifyContent: "center",
  },
  vehicleCopy: { flex: 1, marginLeft: spacing.md },
  vehicleTitle: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  vehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  asking: { alignItems: "flex-end" },
  askingLabel: { color: colors.muted, fontSize: 7, fontWeight: "700" },
  askingPrice: {
    color: colors.brandBlue,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  offerBox: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  label: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  input: {
    height: 50,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  offerPreview: {
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 5,
  },
  quickAmounts: { gap: 6, marginTop: spacing.lg },
  quickChip: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FAFAFA",
  },
  quickText: { color: colors.text, fontSize: 9, fontWeight: "600" },
  primaryButton: { marginTop: spacing.lg },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E8BABA",
    backgroundColor: "#FFF5F5",
  },
  errorText: { flex: 1, color: colors.danger, fontSize: 9 },
  offerCard: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  acceptedCard: { borderColor: "#A7D4C2" },
  offerTop: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F2F7F9",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.brandBlue, fontSize: 9, fontWeight: "700" },
  offerIdentity: { flex: 1, marginLeft: spacing.sm },
  offerName: { flex: 1, color: colors.text, fontSize: 11, fontWeight: "700" },
  offerTime: { color: colors.muted, fontSize: 8, marginTop: 3 },
  status: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusText: { fontSize: 7, fontWeight: "700", letterSpacing: 0.4 },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#ECECEC",
  },
  amountLabel: { color: colors.muted, fontSize: 8, fontWeight: "700" },
  amountValue: { color: colors.brandBlue, fontSize: 18, fontWeight: "800" },
  counterLabel: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "700",
    marginTop: spacing.md,
  },
  counterInput: {
    height: 42,
    marginTop: 5,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
  },
  actions: { flexDirection: "row", gap: 6, marginTop: spacing.md },
  actionsDisabled: { opacity: 0.5 },
  rejectButton: {
    flex: 0.8,
    height: 40,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  rejectText: { color: colors.danger, fontSize: 9, fontWeight: "700" },
  counterButton: {
    flex: 1.15,
    height: 40,
    borderWidth: 1,
    borderColor: colors.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  counterText: { color: colors.brandBlue, fontSize: 9, fontWeight: "700" },
  acceptButton: {
    flex: 1.25,
    height: 40,
    backgroundColor: colors.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  acceptText: { color: colors.surface, fontSize: 9, fontWeight: "700" },
  counterResult: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: "#F4F8FA",
  },
  counterResultLabel: { color: colors.muted, fontSize: 9 },
  counterResultValue: {
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: "700",
  },
  counterHero: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    backgroundColor: "#FFF9E2",
  },
  counterHeroLabel: { color: colors.muted, fontSize: 8, fontWeight: "700" },
  counterHeroValue: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: "800",
    marginTop: 5,
  },
  timeline: { marginTop: spacing.md, gap: spacing.md },
  event: { flexDirection: "row", gap: spacing.sm },
  eventDot: {
    width: 7,
    height: 7,
    marginTop: 3,
    borderRadius: 4,
    backgroundColor: colors.brandBlue,
  },
  eventText: { color: colors.text, fontSize: 9, fontWeight: "600" },
  eventAmount: { color: colors.muted, fontSize: 8, marginTop: 2 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
});
