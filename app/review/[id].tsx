import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { errorMessage } from '@/lib/errors';
import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { colors, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { reviewTagsForRating, normalizeReviewTags } from "@/data/reputation";
import { useMyReviewForTransaction, useMyTransaction, useReviewMutations } from "@/hooks/api";
import { useVehicleById } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { ReviewTagId, TradeRating } from "@/types/reputation";
import {
  GuideScrollView,
  GuideTarget,
} from "@/components/tutorial/GuideTargets";
import { canBuyerReviewSeller } from "@/shared/reviewEligibility";

export default function ReviewTransactionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const raw = useMyTransaction(id);
  const transaction = raw
    ? {
        id: raw.id,
        price: raw.price,
        completedAt: new Date(raw.completedAt).toISOString(),
        vehicleId: raw.vehicleGameId,
        buyer: {
          id: raw.buyerId,
          displayName: raw.buyerName,
          type: raw.buyerType,
        },
        seller: {
          id: raw.sellerId,
          displayName: raw.sellerName,
          type: raw.sellerType,
        },
      }
    : undefined;
  const { submitReview } = useReviewMutations();
  const transactionReviewed = useMyReviewForTransaction(id);
  const vehicle = useVehicleById(transaction?.vehicleId);
  const [rating, setRating] = useState<TradeRating>(5);
  const [tagIds, setTagIds] = useState<ReviewTagId[]>([]);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const otherParty =
    transaction?.buyer.id === player.id
      ? transaction.seller
      : transaction?.seller.id === player.id
        ? transaction.buyer
        : undefined;

  const eligible = raw ? canBuyerReviewSeller(raw, player.id) : false;
  const alreadyReviewed = transactionReviewed === true;

  if (!transaction || !vehicle || !otherParty || !eligible)
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader
          title="İşlem Değerlendirmesi"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>
            Değerlendirilebilir işlem bulunamadı.
          </Text>
        </View>
      </ScreenSafeArea>
    );

  const submit = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await submitReview({
        transactionId: transaction.id as any,
        rating,
        tagIds,
      });
      setSubmitted(true);
    } catch (reason) {
      setError(errorMessage(reason, "Değerlendirme kaydedilemedi. Lütfen tekrar dene."));
    } finally {
      setBusy(false);
    }
  };

  if (submitted || alreadyReviewed)
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader
          title="Değerlendirme Tamamlandı"
          compact
          onBack={() => router.dismissTo("/reviews")}
        />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.success}>
            <AppIcon name="verified" size={34} color={colors.success} />
            <Text style={styles.successTitle}>
              {submitted ? "Değerlendirmen kaydedildi" : "Bu işlemi değerlendirdin"}
            </Text>
            {submitted ? <Text style={styles.successStars}>
              {"★".repeat(rating)}
              {"☆".repeat(5 - rating)}
            </Text> : null}
            <Text style={styles.successText}>
              {otherParty.displayName} için verdiğin puan yalnızca itibar
              ortalamasını etkiler; seviyeyi etkilemez.
            </Text>
          </View>
          <ActionButton
            label="Değerlendirmelerime Dön"
            tone="secondary"
            onPress={() => router.dismissTo("/reviews")}
            style={styles.returnButton}
          />
        </ScrollView>
      </ScreenSafeArea>
    );

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader
        title="İşlem Değerlendirmesi"
        compact
        onBack={() => router.back()}
      />
      <GuideScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.transactionCard}>
          <View style={styles.vehicleIcon}>
            <AppIcon name="car" size={22} color={colors.brandBlue} />
          </View>
          <View style={styles.transactionCopy}>
            <Text style={styles.vehicleName}>
              {vehicle.brand} {vehicle.model} {vehicle.trim}
            </Text>
            <Text style={styles.transactionMeta}>
              {formatPrice(transaction.price)} ·{" "}
              {formatDate(transaction.completedAt)}
            </Text>
          </View>
        </View>
        <View style={styles.personCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {initials(otherParty.displayName)}
            </Text>
          </View>
          <View style={styles.personCopy}>
            <Text style={styles.personLabel}>DEĞERLENDİRİLEN OYUNCU</Text>
            <Text style={styles.personName}>{otherParty.displayName}</Text>
          </View>
          <AppIcon name="verified" size={18} color={colors.brandBlue} />
        </View>

        <GuideTarget id="review.rating">
          <View style={styles.ratingCard}>
            <Text style={styles.question}>İşlem deneyimin nasıldı?</Text>
            <Text style={styles.ratingHint}>
              Yıldız puanı oyuncunun itibarını belirler.
            </Text>
            <View style={styles.stars}>
              {([1, 2, 3, 4, 5] as TradeRating[]).map((value) => (
                <Pressable
                  accessibilityLabel={`${value} yıldız ver`}
                  key={value}
                  onPress={() => {
                    setRating(value);
                    setTagIds((previous) => normalizeReviewTags(value, previous));
                  }}
                  style={styles.starButton}
                >
                  <Text
                    style={[styles.star, value <= rating && styles.starActive]}
                  >
                    ★
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.ratingValue}>{rating}.0 / 5</Text>
          </View>
        </GuideTarget>

        <Text style={styles.sectionTitle}>
          İşlem etiketleri <Text style={styles.optional}>(isteğe bağlı)</Text>
        </Text>
        <View style={styles.tags}>
            {reviewTagsForRating(rating).map((tag) => {
              const selected = tagIds.includes(tag.id);
              return (
                <Pressable
                  accessibilityLabel={`${tag.label}${selected ? " seçili" : " seç"}`}
                  key={tag.id}
                  onPress={() =>
                    setTagIds((current) =>
                      selected
                        ? current.filter((id) => id !== tag.id)
                        : current.length < 3
                          ? [...current, tag.id]
                          : current,
                    )
                  }
                  style={[styles.tag, selected && styles.tagSelected]}
                >
                  <AppIcon
                    name={selected ? "verified" : "add"}
                    size={14}
                    color={selected ? colors.success : colors.brandBlue}
                  />
                  <Text
                    style={[styles.tagText, selected && styles.tagTextSelected]}
                  >
                    {tag.label}
                  </Text>
                </Pressable>
              );
            })}
        </View>
        <View style={styles.notice}>
          <AppIcon name="shield" size={18} color={colors.brandBlue} />
          <Text style={styles.noticeText}>
            Her oyuncu bu işlem için yalnızca bir kez puan verebilir. Seviye ve
            itibar birbirinden ayrı hesaplanır.
          </Text>
        </View>
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <ActionButton
            accessibilityLabel="Değerlendirmeyi gönder"
            label={`${rating} Yıldız · Değerlendirmeyi Gönder`}
            icon="verified"
            busy={busy}
            onPress={submit}
            style={styles.submitButton}
        />
      </GuideScrollView>
    </ScreenSafeArea>
  );
}

const initials = (value: string) =>
  value
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase(runtimeLocaleTag());
const formatDate = (value: string) =>
  new Intl.DateTimeFormat(runtimeLocaleTag(), {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  transactionCard: {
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
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  transactionCopy: { flex: 1, marginLeft: spacing.md },
  vehicleName: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  transactionMeta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  personCard: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  avatar: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#EDF4F7",
  },
  avatarText: { color: colors.brandBlue, fontSize: 10, fontWeight: "800" },
  personCopy: { flex: 1, marginLeft: spacing.md },
  personLabel: {
    color: colors.muted,
    fontSize: 7,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  personName: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 4,
  },
  ratingCard: {
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.xl,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  question: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  ratingHint: { color: colors.muted, fontSize: 9, marginTop: 5 },
  stars: { flexDirection: "row", marginTop: spacing.lg },
  starButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  star: { color: "#D5D5D5", fontSize: 34 },
  starActive: { color: "#E2B600" },
  ratingValue: {
    color: colors.brandBlue,
    fontSize: 11,
    fontWeight: "800",
    marginTop: spacing.sm,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "800",
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  optional: { color: colors.muted, fontSize: 9, fontWeight: "400" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tag: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: colors.surface,
  },
  tagSelected: { borderColor: "#A7D4C2", backgroundColor: colors.successSoft },
  tagText: { color: colors.brandBlue, fontSize: 8, fontWeight: "700" },
  tagTextSelected: { color: colors.success },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 },
  error: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E8BABA",
    backgroundColor: "#FFF5F5",
  },
  errorText: { color: colors.danger, fontSize: 9 },
  submitButton: { marginTop: spacing.lg },
  returnButton: { marginTop: spacing.sm },
  success: {
    alignItems: "center",
    padding: spacing.xxxl,
    borderTopWidth: 3,
    borderTopColor: colors.success,
    backgroundColor: colors.surface,
  },
  successTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "800",
    marginTop: spacing.md,
  },
  successStars: { color: "#E2B600", fontSize: 27, marginTop: spacing.md },
  successText: {
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
    textAlign: "center",
    marginTop: spacing.md,
  },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
});
