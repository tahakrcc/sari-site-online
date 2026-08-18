import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { AppIcon } from "@/components/ui/AppIcon";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { colors, radius, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { levelProgressPercent } from "@/data/levels";
import { useDeleteAccountMutation, useMyListings } from "@/hooks/api";
import { useAllVehicles } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { useAuthActions } from "@convex-dev/auth/react";
import { useState } from "react";
import { GuideTarget } from "@/components/tutorial/GuideTargets";

export default function ProfileScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const { signOut } = useAuthActions();
  const deleteAccount = useDeleteAccountMutation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const confirmDeleteAccount = async () => {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteAccount({});
      await signOut();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Hesap silinemedi. Lütfen tekrar deneyin.",
      );
      setDeleteBusy(false);
    }
  };
  const vehicles = useAllVehicles();
  const successRate = player.stats.saleCount
    ? Math.round(
        (player.stats.successfulSaleCount / player.stats.saleCount) * 100,
      )
    : 0;
  const levelProgress = levelProgressPercent(player.xp, player.level);
  const showcaseVehicles = player.showcaseVehicleIds
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const ownedVehicles = player.ownedVehicleIds
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const totalActiveListings = useMyListings().length;

  const stats = [
    { value: player.stats.purchaseCount.toString(), label: "Alış" },
    { value: player.stats.saleCount.toString(), label: "Satış" },
    { value: `%${successRate}`, label: "Başarı" },
    { value: player.reputation.rating.toFixed(1), label: "İtibar" },
  ];

  return (
    <View style={styles.screen}>
      <MarketHeader title="Profil" compact />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Avatar ve çerçeve seç"
            onPress={() => router.push("/profile/appearance")}
            style={styles.avatarButton}
          >
            <PlayerAvatar
              style={player.avatarStyle}
              frame={player.profileFrame}
              size={72}
            />
            <View style={styles.avatarEditBadge}>
              <AppIcon name="settings" size={11} color={colors.surface} />
            </View>
          </Pressable>
          <View style={styles.profileCopy}>
            <Text style={styles.username}>{player.displayName}</Text>
            <Text style={styles.handle}>
              @{player.username} · {player.city}
            </Text>
            <View style={styles.rating}>
              <Text style={styles.star}>★</Text>
              <Text style={styles.ratingText}>
                {player.reputation.rating.toFixed(1)}
              </Text>
              <Text style={styles.ratingCount}>
                {" "}
                · {player.reputation.reviewCount} değerlendirme
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityLabel="Profili düzenle"
            style={styles.settings}
            onPress={() => router.push("/profile/edit")}
          >
            <AppIcon name="settings" size={19} color={colors.brandBlue} />
          </Pressable>
        </View>

        <View style={styles.socialRow}>
          <SocialItem
            value={player.followerCount.toString()}
            label="Takipçi"
            onPress={() => router.push(`/player-connections/${player.id}?tab=followers`)}
          />
          <SocialItem
            value={player.followingPlayerIds.length.toString()}
            label="Takip"
            onPress={() => router.push(`/player-connections/${player.id}?tab=following`)}
          />
          <SocialItem
            value={player.achievements.length.toString()}
            label="Başarım"
          />
        </View>

        <GuideTarget id="profile.level">
          <Pressable
            accessibilityLabel="Seviye ve XP detaylarını aç"
            onPress={() => router.push("/profile/level")}
            style={styles.levelCard}
          >
            <View style={styles.levelRow}>
              <Text style={styles.levelTitle}>
                Seviye {player.level} · {player.levelTitle}
              </Text>
              <Text style={styles.xp}>
                {player.xp.toLocaleString(runtimeLocaleTag())} /{" "}
                {player.nextLevelXp.toLocaleString(runtimeLocaleTag())} XP
              </Text>
            </View>
            <View style={styles.progress}>
              <View
                style={[styles.progressFill, { width: `${levelProgress}%` }]}
              />
            </View>
            <View style={styles.levelFooter}>
              <Text style={styles.levelFooterText}>
                XP geçmişi ve çerçeveler
              </Text>
              <AppIcon name="right" size={14} color="#C8DCE7" />
            </View>
          </Pressable>
        </GuideTarget>

        <View style={styles.stats}>
          {stats.map((stat, index) => (
            <View
              key={stat.label}
              style={[
                styles.stat,
                index === stats.length - 1 && styles.lastStat,
              ]}
            >
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <SectionHeading
          title="Varlıklarım"
          subtitle="Garaj ve koleksiyon özeti"
          actionLabel="Envanteri Aç"
          onAction={() => router.push("/inventory")}
          style={styles.sectionHeading}
        />
        <GuideTarget id="profile.inventory">
          <View style={styles.assetCard}>
            <View style={styles.assetRow}>
              <View style={styles.assetCol}>
                <Text style={styles.assetCount}>{ownedVehicles.length}</Text>
                <Text style={styles.assetColLabel}>Garajımdaki araç</Text>
              </View>
              <Pressable
                accessibilityLabel="İlanlarımı aç"
                onPress={() => router.push("/my-listings")}
                style={styles.assetCol}
              >
                <Text style={styles.assetCount}>{totalActiveListings}</Text>
                <Text style={styles.assetColLabel}>Aktif ilan</Text>
                <Text style={styles.assetLink}>İlanlarım ›</Text>
              </Pressable>
            </View>
            <View style={styles.assetFinance}>
              <FinanceItem
                label="Toplam işlem hacmi"
                value={formatPrice(player.stats.totalTradeVolume)}
              />
              <FinanceItem
                label="Toplam Kâr / Zarar"
                value={formatPrice(player.stats.totalProfit)}
                tone={player.stats.totalProfit < 0 ? "negative" : "positive"}
              />
            </View>
          </View>
        </GuideTarget>

        <SectionHeading
          title="Hızlı Erişim"
          subtitle="Sık kullanılan sayfalar"
          style={styles.sectionHeading}
        />
        <View style={styles.quickGrid}>
          <QuickTile icon="rare" label="Ödüller" onPress={() => router.push("/rewards")} />
          <QuickTile icon="rare" label="Galeriler" onPress={() => router.push("/galleries")} />
          <QuickTile icon="profile" label="Oyuncular" onPress={() => router.push("/players")} />
          <QuickTile symbol="★" label="Değerlendirmeler" onPress={() => router.push("/reviews")} />
          <QuickTile symbol="♛" label="Garaj Yarışması" onPress={() => router.push("/garage-contest")} />
          <QuickTile icon="warning" label="Şikâyetlerim" onPress={() => router.push("/my-reports")} />
          <QuickTile icon="shield" label="Engellenenler" onPress={() => router.push("/blocked")} />
        </View>
        <Pressable
          accessibilityLabel={player.gallery ? "Galerimi aç" : "Galeri kur"}
          onPress={() =>
            router.push(
              player.gallery ? `/gallery/${player.id}` : "/gallery/manage",
            )
          }
          style={styles.galleryLink}
        >
          <View style={styles.galleryIcon}>
            <Text style={styles.galleryMonogram}>SS</Text>
          </View>
          <View style={styles.reputationCopy}>
            <Text style={styles.reputationTitle}>
              {player.gallery?.name ?? "Kendi galerini kur"}
            </Text>
            <Text style={styles.reputationText}>
              {player.gallery
                ? `${player.gallery.slug} · Galeri profilin aktif`
                : player.level >= 10
                  ? "Galeri adı, vitrin ve sosyal kimlik oluştur"
                  : "Seviye 10’da açılır"}
            </Text>
          </View>
          <AppIcon
            name={player.level >= 10 ? "right" : "lock"}
            size={15}
            color={colors.subtle}
          />
        </Pressable>

        <SectionHeading
          title="Araç Vitrinim"
          subtitle={`${showcaseVehicles.length}/${player.gallery?.benefits?.showcaseSlots ?? 3} alan kullanılıyor`}
          actionLabel="Düzenle"
          onAction={() => router.push("/profile/showcase")}
          style={styles.sectionHeading}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.showcase}
        >
          {showcaseVehicles.map((vehicle) => (
            <View key={vehicle.id} style={styles.showcaseCar}>
              <View pointerEvents="none" style={styles.showcaseCanvas}>
                <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} />
              </View>
              <View style={styles.carCopy}>
                <Text style={styles.carTitle}>
                  {vehicle.brand} {vehicle.model}
                </Text>
                <Text style={styles.carMeta}>
                  {vehicle.year} · {vehicle.trim}
                </Text>
              </View>
            </View>
          ))}
          {Array.from({
            length: Math.min(
              3,
              Math.max(
                0,
                (player.gallery?.benefits?.showcaseSlots ?? 3) -
                  showcaseVehicles.length,
              ),
            ),
          }).map((_, index) => (
            <Pressable
              key={`empty-${index}`}
              style={styles.emptySlot}
              onPress={() => router.push("/profile/showcase")}
            >
              <AppIcon name="add" size={21} color={colors.subtle} />
              <Text style={styles.emptyText}>Araç ekle</Text>
            </Pressable>
          ))}
        </ScrollView>

        {player.role === "admin" ? (
          <SectionHeading
            title="Yönetim Araçları"
            subtitle="Yalnızca yöneticilere görünür"
            style={styles.sectionHeading}
          />
        ) : null}
        {player.role === "admin" && (
          <Pressable
            accessibilityLabel="Yönetim merkezini aç"
            onPress={() => router.push("/admin")}
            style={styles.contestLink}
          >
            <View style={styles.reputationIcon}>
              <AppIcon name="shield" size={18} color={colors.brandBlue} />
            </View>
            <View style={styles.reputationCopy}>
              <Text style={styles.reputationTitle}>Yönetim Merkezi</Text>
              <Text style={styles.reputationText}>
                Oyuncular · bakiye/XP/seviye · araç · duyuru · moderasyon · denetim
              </Text>
            </View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        )}

        <Pressable
          accessibilityLabel="Çıkış yap"
          onPress={() => signOut()}
          style={styles.signOutButton}
        >
          <Text style={styles.signOutText}>Çıkış Yap</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Hesabı kalıcı olarak sil"
          onPress={() => setDeleteOpen(true)}
          style={styles.deleteAccountButton}
        >
          <Text style={styles.deleteAccountText}>
            Hesabımı Kalıcı Olarak Sil
          </Text>
        </Pressable>
      </ScrollView>
      <Modal
        visible={deleteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !deleteBusy && setDeleteOpen(false)}
      >
        <View style={styles.deleteOverlay}>
          <View style={styles.deleteDialog}>
            <View style={styles.deleteIcon}>
              <AppIcon name="warning" size={24} color={colors.danger} />
            </View>
            <Text style={styles.deleteTitle}>
              Hesabın kalıcı olarak silinsin mi?
            </Text>
            <Text style={styles.deleteMessage}>
              Profilin, aktif ilanların, mesajların, tekliflerin ve kişisel oyun
              verilerin silinir. Tamamlanmış işlem kayıtlarında yalnızca anonim
              kayıt tutulabilir. Bu işlem geri alınamaz.
            </Text>
            {deleteError ? (
              <Text style={styles.deleteError}>{deleteError}</Text>
            ) : null}
            <View style={styles.deleteActions}>
              <Pressable
                disabled={deleteBusy}
                onPress={() => setDeleteOpen(false)}
                style={styles.deleteCancel}
              >
                <Text style={styles.deleteCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                disabled={deleteBusy}
                onPress={confirmDeleteAccount}
                style={styles.deleteConfirm}
              >
                {deleteBusy ? (
                  <ActivityIndicator color={colors.surface} />
                ) : (
                  <Text style={styles.deleteConfirmText}>
                    Kalıcı Olarak Sil
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SocialItem({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} listesini aç`}
        onPress={onPress}
        style={({ pressed }) => [styles.socialItem, pressed && styles.socialItemPressed]}
      >
        <Text style={styles.socialValue}>{value}</Text>
        <Text style={styles.socialLabel}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.socialItem}>
      <Text style={styles.socialValue}>{value}</Text>
      <Text style={styles.socialLabel}>{label}</Text>
    </View>
  );
}

function FinanceItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative";
}) {
  return (
    <View style={styles.financeItem}>
      <Text style={styles.financeLabel}>{label}</Text>
      <Text
        style={[
          styles.financeValue,
          tone === "positive" && styles.positive,
          tone === "negative" && styles.negative,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function QuickTile({ icon, symbol, label, onPress }: { icon?: string; symbol?: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={`${label} sayfasını aç`} onPress={onPress} style={styles.quickTile}>
      <View style={styles.quickTileIcon}>
        {symbol ? (
          <Text style={styles.quickTileSymbol}>{symbol}</Text>
        ) : (
          <AppIcon name={icon as any} size={20} color={colors.brandBlue} />
        )}
      </View>
      <Text style={styles.quickTileLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  assetCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: spacing.md },
  assetRow: { flexDirection: "row" },
  assetCol: { flex: 1, alignItems: "center", paddingVertical: spacing.sm },
  assetCount: { color: colors.ink, fontSize: 26, fontWeight: "900" },
  assetColLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },
  assetLink: { color: colors.brandBlue, fontSize: 9, fontWeight: "800", marginTop: 5 },
  assetFinance: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: "#EEEEEE" },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  quickTile: { width: "31.5%", aspectRatio: 1.2, alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quickTileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#EEF5F8" },
  quickTileSymbol: { color: colors.brandBlue, fontSize: 19, fontWeight: "900" },
  quickTileLabel: { color: colors.text, fontSize: 8, fontWeight: "800", textAlign: "center", paddingHorizontal: 4 },
  signOutButton: {
    height: 48,
    marginTop: spacing.xl,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  signOutText: { color: colors.danger, fontSize: 12, fontWeight: "800" },
  deleteAccountButton: {
    height: 44,
    marginTop: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteAccountText: {
    color: colors.muted,
    fontSize: 9,
    textDecorationLine: "underline",
  },
  deleteOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  deleteDialog: {
    width: "100%",
    maxWidth: 420,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  deleteIcon: {
    width: 48,
    height: 48,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    backgroundColor: "#FFF0F0",
  },
  deleteTitle: {
    marginTop: spacing.md,
    color: colors.ink,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  deleteMessage: {
    marginTop: spacing.sm,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 16,
    textAlign: "center",
  },
  deleteError: {
    marginTop: spacing.sm,
    color: colors.danger,
    fontSize: 9,
    textAlign: "center",
  },
  deleteActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  deleteCancel: {
    flex: 1,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  deleteCancelText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  deleteConfirm: {
    flex: 1,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.danger,
  },
  deleteConfirmText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  profileCard: { flexDirection: "row", alignItems: "center" },
  avatarButton: { position: "relative" },
  avatarEditBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  avatarFrame: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    padding: 3,
    borderWidth: 1,
    borderColor: "#B9CFDB",
  },
  silverFrame: { borderColor: "#8799A3", backgroundColor: "#EEF2F4" },
  goldFrame: { borderColor: colors.primaryDark },
  platinumFrame: {
    borderColor: "#5C7B8D",
    backgroundColor: "#E7F0F4",
    borderWidth: 2,
  },
  legendFrame: {
    borderColor: "#7B4B9D",
    backgroundColor: "#F2EAF8",
    borderWidth: 2,
  },
  avatar: {
    flex: 1,
    borderRadius: radius.sm,
    backgroundColor: "#EDF4F7",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.brandBlue, fontSize: 16, fontWeight: "700" },
  profileCopy: { flex: 1, marginLeft: spacing.md },
  username: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  handle: { color: colors.muted, fontSize: 10, marginTop: 3 },
  rating: { flexDirection: "row", marginTop: 6 },
  star: { color: colors.primaryDark, fontSize: 11 },
  ratingText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
    marginLeft: 3,
  },
  ratingCount: { color: colors.subtle, fontSize: 10 },
  settings: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  socialRow: {
    flexDirection: "row",
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  socialItem: {
    flex: 1,
    paddingVertical: spacing.md,
    alignItems: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  socialItemPressed: { backgroundColor: colors.infoSoft },
  socialValue: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  socialLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },
  levelCard: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.sm,
    backgroundColor: colors.brandBlue,
  },
  levelRow: { flexDirection: "row", justifyContent: "space-between" },
  levelTitle: { color: colors.surface, fontSize: 12, fontWeight: "700" },
  xp: { color: "#C8DCE7", fontSize: 9 },
  progress: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.brandBlueDark,
    marginTop: spacing.md,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  levelFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    marginTop: spacing.sm,
  },
  levelFooterText: { color: "#C8DCE7", fontSize: 8, marginRight: 4 },
  stats: {
    flexDirection: "row",
    marginTop: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: spacing.lg,
  },
  stat: {
    flex: 1,
    alignItems: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  lastStat: { borderRightWidth: 0 },
  statValue: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  statLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },
  ownedEmpty: {
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  ownedEmptyText: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  portfolio: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  portfolioTile: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  portfolioMark: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  portfolioMarkText: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "900",
  },
  portfolioCount: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 6,
  },
  portfolioLabel: {
    color: colors.text,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 2,
  },
  portfolioSub: { color: colors.subtle, fontSize: 7, marginTop: 1 },
  financeGrid: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  financeItem: {
    flex: 1,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  financeLabel: { color: colors.muted, fontSize: 9 },
  financeValue: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 5,
  },
  positive: { color: colors.success },
  negative: { color: colors.danger },
  reputationLink: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  notifBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.danger,
    marginRight: spacing.sm,
  },
  notifBadgeText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  reputationIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2CB6E",
    backgroundColor: "#FFF9E2",
  },
  reputationStar: { color: "#C99D00", fontSize: 20 },
  reputationCopy: { flex: 1, marginLeft: spacing.md },
  reputationTitle: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  reputationText: { color: colors.muted, fontSize: 8, marginTop: 4 },
  galleryLink: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
  },
  galleryIcon: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  galleryMonogram: { color: colors.primary, fontSize: 10, fontWeight: "900" },
  contestLink: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  contestCrown: {
    width: 38,
    color: colors.primaryDark,
    fontSize: 24,
    textAlign: "center",
  },
  promotionIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2CB6E",
    backgroundColor: "#FFF9E2",
  },
  promotionIconText: {
    color: colors.primaryDark,
    fontSize: 21,
    fontWeight: "900",
  },
  sectionHeading: { marginTop: spacing.xxl, marginBottom: spacing.sm },
  showcase: { gap: spacing.sm, paddingRight: spacing.lg },
  showcaseCar: {
    width: 132,
    borderRadius: radius.sm,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  showcaseCanvas: { height: 112, width: "100%", backgroundColor: "#E9EBEE" },
  carCopy: { padding: spacing.sm },
  carTitle: { color: colors.text, fontSize: 11, fontWeight: "700" },
  carMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  emptySlot: {
    width: 132,
    minHeight: 141,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.subtle,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});
