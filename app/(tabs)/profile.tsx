import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useRouter } from "expo-router";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View, TextInput } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";

import { AppIcon, AppIconName } from "@/components/ui/AppIcon";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { BadgeChip } from "@/components/ui/BadgeChip";
import { colors, radius, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { levelProgressPercent } from "@/data/levels";
import { badgeById, earnedBadgeIds } from "@/data/badges";
import { useDeleteAccountMutation, useMyListings } from "@/hooks/api";
import { useVehiclesByIds } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { GuideTarget } from "@/components/tutorial/GuideTargets";
import { MAX_SHOWCASE_VEHICLES } from "@/shared/showcase";

// Satır renk paleti (sahibinden tarzı renkli ikonlar).
const TONE = {
  blue: { fg: colors.brandBlue, bg: "#EAF3F8" },
  gold: { fg: "#C08A00", bg: "#FFF7DD" },
  green: { fg: colors.success, bg: "#E7F5EE" },
  purple: { fg: "#7B4B9D", bg: "#F2EAF8" },
  orange: { fg: "#C97A1E", bg: "#FBEFE0" },
  red: { fg: colors.danger, bg: "#FDECEC" },
} as const;

export default function ProfileScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const { signOut } = useAuthActions();
  const deleteAccount = useDeleteAccountMutation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const confirmDeleteAccount = async () => {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteAccount({ confirm: "HESABIMI SİL" });
      await signOut();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Hesap silinemedi. Lütfen tekrar deneyin.");
      setDeleteBusy(false);
    }
  };

  const vehicles = useVehiclesByIds(player.showcaseVehicleIds);
  const successRate = player.stats.saleCount ? Math.round((player.stats.successfulSaleCount / player.stats.saleCount) * 100) : 0;
  const levelProgress = levelProgressPercent(player.xp, player.level);
  const everChampion = player.garageContestAwards.some((award) => award.rank === 1);
  const earnedBadges = earnedBadgeIds(player.achievements.map((a) => a.id), everChampion, player.temporaryBadgeId);
  const showcaseVehicles = player.showcaseVehicleIds
    .slice(0, MAX_SHOWCASE_VEHICLES)
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const ownedCount = player.ownedVehicleIds.length;
  const totalActiveListings = useMyListings().length;
  const showcaseSlots = MAX_SHOWCASE_VEHICLES;

  const stats = [
    { value: player.stats.purchaseCount.toString(), label: "Alış" },
    { value: player.stats.saleCount.toString(), label: "Satış" },
    { value: player.reputation.rating.toFixed(1), label: "İtibar" },
  ];

  return (
    <View style={styles.screen}>
      <MarketHeader title="Profilim" compact />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* ---- Markalı hero ---- */}
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Pressable
              accessibilityLabel="Avatar ve çerçeve seç"
              onPress={() => router.push("/profile/appearance")}
              style={styles.avatarButton}
            >
              <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={64} />
              <View style={styles.avatarEditBadge}>
                <AppIcon name="settings" size={10} color={colors.ink} />
              </View>
            </Pressable>
            <View style={styles.heroCopy}>
              <Text style={styles.heroName} numberOfLines={1}>{player.displayName}</Text>
              <Text style={styles.heroHandle} numberOfLines={1}>@{player.username} · {player.city}</Text>
              <View style={styles.heroTags}>
                <View style={styles.levelPill}>
                  <Text style={styles.levelPillText}>Sv {player.level} · {player.levelTitle}</Text>
                </View>
                <BadgeChip badgeId={player.equippedBadgeId} />
              </View>
            </View>
            <Pressable accessibilityLabel="Ayarlar" onPress={() => router.push("/settings" as never)} style={styles.heroSettings}>
              <AppIcon name="settings" size={18} color={colors.primary} />
            </Pressable>
          </View>

          <View style={styles.heroRatingRow}>
            <Text style={styles.heroStar}>★</Text>
            <Text style={styles.heroRating}>{player.reputation.rating.toFixed(1)}</Text>
            <Text style={styles.heroRatingCount}>· {player.reputation.reviewCount} değerlendirme</Text>
          </View>

          <View style={styles.balanceRow}>
            <Text style={styles.balanceLabel}>BAKİYE</Text>
            <Text style={styles.balanceValue}>{formatPrice(player.balance)}</Text>
          </View>

          {/* Hızlı sekmeler */}
          <View style={styles.quickTabs}>
            <QuickTab value={ownedCount} label="Garajım" onPress={() => router.push("/inventory")} />
            <QuickTab value={totalActiveListings} label="İlanlarım" onPress={() => router.push("/my-listings")} border />
            <QuickTab
              value={player.followerCount}
              label="Takipçi"
              onPress={() => router.push(`/player-connections/${player.id}?tab=followers`)}
            />
          </View>
        </View>

        {/* ---- Seviye / XP ---- */}
        <GuideTarget id="profile.level">
          <Pressable accessibilityLabel="Seviye ve XP detaylarını aç" onPress={() => router.push("/profile/level")} style={styles.levelCard}>
            <View style={styles.levelRow}>
              <Text style={styles.levelTitle}>Seviye {player.level} · {player.levelTitle}</Text>
              <Text style={styles.xp}>
                {player.xp.toLocaleString(runtimeLocaleTag())} / {player.nextLevelXp.toLocaleString(runtimeLocaleTag())} XP
              </Text>
            </View>
            <View style={styles.progress}>
              <View style={[styles.progressFill, { width: `${levelProgress}%` }]} />
            </View>
            <View style={styles.levelFooter}>
              <Text style={styles.levelFooterText}>XP geçmişi ve çerçeveler</Text>
              <AppIcon name="right" size={13} color="#C8DCE7" />
            </View>
          </Pressable>
        </GuideTarget>

        {/* ---- İstatistikler ---- */}
        <View style={styles.stats}>
          {stats.map((stat, index) => (
            <View key={stat.label} style={[styles.stat, index === stats.length - 1 && styles.lastStat]}>
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        {/* ---- Finans özeti ---- */}
        <GuideTarget id="profile.inventory">
          <View style={styles.financeCard}>
            <FinanceItem label="Toplam işlem hacmi" value={formatPrice(player.stats.totalTradeVolume)} />
            <View style={styles.financeDivider} />
            <FinanceItem
              label="Toplam Kâr / Zarar"
              value={formatPrice(player.stats.totalProfit)}
              tone={player.stats.totalProfit < 0 ? "negative" : "positive"}
            />
          </View>
        </GuideTarget>

        {/* ---- Galeri kartı ---- */}
        <Pressable
          accessibilityLabel={player.gallery ? "Galerimi aç" : "Galeri kur"}
          onPress={() => router.push(player.gallery ? `/gallery/${player.id}` : "/gallery/manage")}
          style={[
            styles.galleryLink,
            player.gallery && player.level >= 25 && { borderColor: '#FFE4B5', borderWidth: 2, backgroundColor: '#FFFAF0' },
            player.gallery && player.level >= 15 && player.level < 25 && { borderColor: '#B0E0E6', borderWidth: 2, backgroundColor: '#F4FAFF' }
          ]}
        >
          <View style={styles.galleryIcon}><Text style={styles.galleryMonogram}>{player.gallery?.logoText ?? "SS"}</Text></View>
          <View style={styles.rowCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.galleryTitle}>{player.gallery?.name ?? "Kendi galerini kur"}</Text>

              {player.gallery && player.level >= 15 && player.level < 25 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0F8FF', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: '#B0E0E6' }}>
                  <Text style={{ color: '#4682B4', fontSize: 7, fontWeight: '900' }}>PRO GALERİ</Text>
                </View>
              )}
            </View>
            <Text style={styles.gallerySub}>
              {player.gallery
                ? `${player.gallery.slug} · Galeri profilin aktif`
                : player.level >= 10
                  ? "Galeri adı, vitrin ve sosyal kimlik oluştur"
                  : "Seviye 10’da açılır"}
            </Text>
          </View>
          <AppIcon name={player.gallery || player.level >= 10 ? "right" : "lock"} size={15} color={colors.subtle} />
        </Pressable>

        {/* ---- Araç Vitrinim ---- */}
        <SectionHeading
          title="Araç Vitrinim"
          subtitle={`${showcaseVehicles.length}/${showcaseSlots} alan kullanılıyor`}
          actionLabel="Düzenle"
          onAction={() => router.push("/profile/showcase")}
          style={styles.sectionHeading}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.showcase}>
          {showcaseVehicles.map((vehicle) => (
            <View key={vehicle.id} style={styles.showcaseCar}>
              <View pointerEvents="none" style={styles.showcaseCanvas}>
                <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} style={{ height: "100%" }} />
              </View>
              <View style={styles.carCopy}>
                <Text style={styles.carTitle}>{vehicle.brand} {vehicle.model}</Text>
                <Text style={styles.carMeta}>{vehicle.year} · {vehicle.trim}</Text>
              </View>
            </View>
          ))}
          {Array.from({ length: Math.min(3, Math.max(0, showcaseSlots - showcaseVehicles.length)) }).map((_, index) => (
            <Pressable key={`empty-${index}`} style={styles.emptySlot} onPress={() => router.push("/profile/showcase")}>
              <AppIcon name="add" size={21} color={colors.subtle} />
              <Text style={styles.emptyText}>Araç ekle</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* ---- Gruplu listeler ---- */}
        <SectionLabel>GARAJIM & İLANLARIM</SectionLabel>
        <View style={styles.group}>
          <Row icon="car" tone="blue" title="Garajım" value={`${ownedCount}`} onPress={() => router.push("/inventory")} />
          <Row icon="warning" tone="orange" title="Araç Olayları ve Kazalar" onPress={() => router.push("/profile/events")} />
          <Row icon="document" tone="green" title="İlanlarım" value={`${totalActiveListings}`} onPress={() => router.push("/my-listings")} />
          <Row icon="heart" tone="red" title="Favorilerim" onPress={() => router.push("/watchlist")} />
          <Row icon="rare" tone="purple" title="Koleksiyonlar" onPress={() => router.push("/collections")} last />
        </View>

        <SectionLabel>OYUN</SectionLabel>
        <View style={styles.group}>
          <Row icon="cart" tone="gold" title="Oyun Parası Mağazası" onPress={() => router.push("/store" as never)} />
          <Row icon="gift" tone="gold" title="Ödül Merkezi" onPress={() => router.push("/rewards")} />
          <Row icon="verified" tone="green" title="Görevler" onPress={() => router.push("/missions")} />
          <Row icon="chartUp" tone="blue" title="Liderlik Tablosu" onPress={() => router.push("/leaderboard" as never)} />
          <Row icon="crown" tone="gold" title="Garaj Yarışması" onPress={() => router.push("/garage-contest")} />
          <Row icon="building" tone="purple" title="Galeriler" onPress={() => router.push("/galleries")} />
          <Row icon="star" tone="orange" title="Değerlendirmeler" onPress={() => router.push("/reviews")} last />
        </View>

        <SectionLabel>SOSYAL</SectionLabel>
        <View style={styles.group}>
          <Row icon="profile" tone="blue" title="Oyuncular" onPress={() => router.push("/players")} />
          <Row icon="bell" tone="purple" title="Bildirimler" onPress={() => router.push("/notifications")} />
          <Row icon="shield" tone="orange" title="Engellenenler" onPress={() => router.push("/blocked")} last />
        </View>

        <SectionLabel>HESAP</SectionLabel>
        <View style={styles.group}>
          <Row icon="settings" tone="blue" title="Ayarlar" onPress={() => router.push("/settings" as never)} />
          <Row icon="warning" tone="orange" title="Şikâyetlerim" onPress={() => router.push("/my-reports")} />
          <Row icon="document" tone="green" title="Yasal Bilgiler" onPress={() => router.push("/legal")} last={player.role === "player"} />
          {player.role !== "player" ? (
            <>
              <Row icon="add" tone="red" title="Araç / İlan Üret" subtitle="Katalogdan manuel araç ve ilan ekle" onPress={() => router.push("/admin/vehicles/new")} />
              <Row icon="shield" tone="red" title="Yönetim Merkezi" subtitle="MFA doğrulaması · oyuncular · moderasyon" onPress={() => router.push("/admin/mfa" as never)} last />
            </>
          ) : null}
        </View>

        <Pressable accessibilityLabel="Çıkış yap" onPress={() => signOut()} style={styles.signOut}>
          <AppIcon name="back" size={16} color={colors.danger} />
          <Text style={styles.signOutText}>Çıkış Yap</Text>
        </Pressable>
        <Pressable accessibilityLabel="Hesabı sil" onPress={() => setDeleteOpen(true)} style={styles.deleteAccountButton}>
          <Text style={styles.deleteAccountText}>Hesabımı Sil</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => !deleteBusy && setDeleteOpen(false)}>
        <View style={styles.deleteOverlay}>
          <View style={styles.deleteDialog}>
            <View style={styles.deleteIcon}><AppIcon name="warning" size={24} color={colors.danger} /></View>
            <Text style={styles.deleteTitle}>Hesabını silmek istediğine emin misin?</Text>
            <Text style={styles.deleteMessage}>
              Aktif ilanların hemen kapanır ve yeniden açılmaz. Hesabını 30 gün içinde tekrar giriş yapıp onaylayarak kurtarabilirsin. Bu sürenin sonunda profilin anonimleştirilir, mesajlarda “Hesap kaldırıldı” görünür ve araçların silinmeden sistemin arşiv havuzuna taşınır.
            </Text>
            <Text style={styles.deleteConfirmPrompt}>Devam etmek için kutucuğa <Text style={{fontWeight: '900'}}>HESABIMI SİL</Text> yazın:</Text>
            <TextInput
              style={styles.deleteConfirmInput}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
              placeholder="HESABIMI SİL"
              placeholderTextColor={colors.subtle}
            />
            {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
            <View style={styles.deleteActions}>
              <Pressable disabled={deleteBusy} onPress={() => { setDeleteOpen(false); setDeleteConfirmText(""); }} style={styles.deleteCancel}>
                <Text style={styles.deleteCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable disabled={deleteBusy || deleteConfirmText !== "HESABIMI SİL"} onPress={confirmDeleteAccount} style={[styles.deleteConfirm, deleteConfirmText !== "HESABIMI SİL" && styles.deleteConfirmDisabled]}>
                {deleteBusy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.deleteConfirmText}>Hesabı Sil</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function QuickTab({ value, label, onPress, border }: { value: number; label: string; onPress: () => void; border?: boolean }) {
  return (
    <Pressable accessibilityLabel={`${label} aç`} onPress={onPress} style={[styles.quickTab, border && styles.quickTabBorder]}>
      <Text style={styles.quickTabValue}>{value}</Text>
      <Text style={styles.quickTabLabel}>{label}</Text>
    </Pressable>
  );
}

function FinanceItem({ label, value, tone }: { label: string; value: string; tone?: "positive" | "negative" }) {
  return (
    <View style={styles.financeItem}>
      <Text style={styles.financeLabel}>{label}</Text>
      <Text style={[styles.financeValue, tone === "positive" && styles.positive, tone === "negative" && styles.negative]}>{value}</Text>
    </View>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

function Row({ icon, tone, title, subtitle, value, onPress, last }: { icon: AppIconName; tone: keyof typeof TONE; title: string; subtitle?: string; value?: string; onPress: () => void; last?: boolean }) {
  const t = TONE[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && styles.rowPressed]}
    >
      <View style={[styles.rowIcon, { backgroundColor: t.bg }]}><AppIcon name={icon} size={18} color={t.fg} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      <AppIcon name="right" size={15} color={colors.subtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  // Hero
  hero: { padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.ink, borderWidth: 2, borderColor: colors.primary },
  heroTop: { flexDirection: "row", alignItems: "center" },
  avatarButton: { position: "relative" },
  avatarEditBadge: { position: "absolute", right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.ink },
  heroCopy: { flex: 1, marginLeft: spacing.md, minWidth: 0 },
  heroName: { color: colors.surface, fontSize: 18, fontWeight: "900", letterSpacing: -0.2 },
  heroHandle: { color: "#B9BDC2", fontSize: 10, marginTop: 3 },
  heroTags: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" },
  levelPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, backgroundColor: colors.primary },
  levelPillText: { color: colors.ink, fontSize: 9, fontWeight: "900" },
  heroSettings: { width: 38, height: 38, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", backgroundColor: "rgba(255,255,255,0.06)" },
  heroRatingRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.md },
  heroStar: { color: colors.primary, fontSize: 12 },
  heroRating: { color: colors.surface, fontSize: 12, fontWeight: "900" },
  heroRatingCount: { color: "#9CA1A7", fontSize: 10 },
  balanceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.12)" },
  balanceLabel: { color: "#9CA1A7", fontSize: 9, fontWeight: "900", letterSpacing: 0.6 },
  balanceValue: { color: colors.primary, fontSize: 20, fontWeight: "900" },
  quickTabs: { flexDirection: "row", marginTop: spacing.md, borderRadius: radius.sm, backgroundColor: "rgba(255,255,255,0.06)" },
  quickTab: { flex: 1, alignItems: "center", paddingVertical: spacing.md },
  quickTabBorder: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  quickTabValue: { color: colors.surface, fontSize: 16, fontWeight: "900" },
  quickTabLabel: { color: "#B9BDC2", fontSize: 9, marginTop: 3, fontWeight: "700" },

  // Level card
  levelCard: { marginTop: spacing.md, padding: spacing.lg, borderRadius: radius.sm, backgroundColor: colors.brandBlue },
  levelRow: { flexDirection: "row", justifyContent: "space-between" },
  levelTitle: { color: colors.surface, fontSize: 12, fontWeight: "800" },
  xp: { color: "#C8DCE7", fontSize: 9 },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.brandBlueDark, marginTop: spacing.md, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3, backgroundColor: colors.primary },
  levelFooter: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", marginTop: spacing.sm },
  levelFooterText: { color: "#C8DCE7", fontSize: 8, marginRight: 4 },

  // Stats
  stats: { flexDirection: "row", marginTop: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingVertical: spacing.lg },
  stat: { flex: 1, alignItems: "center", borderRightWidth: 1, borderRightColor: colors.border },
  lastStat: { borderRightWidth: 0 },
  statValue: { color: colors.ink, fontSize: 16, fontWeight: "900" },
  statLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },

  // Finance
  financeCard: { flexDirection: "row", marginTop: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  financeDivider: { width: 1, backgroundColor: colors.border },
  financeItem: { flex: 1, padding: spacing.md },
  financeLabel: { color: colors.muted, fontSize: 9 },
  financeValue: { color: colors.ink, fontSize: 13, fontWeight: "900", marginTop: 5 },
  positive: { color: colors.success },
  negative: { color: colors.danger },

  // Gallery link
  galleryLink: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md, paddingVertical: spacing.md, paddingLeft: spacing.sm, paddingRight: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: "#D9BD45", backgroundColor: "#FFF9E2" },
  galleryIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink, borderWidth: 2, borderColor: colors.primary },
  galleryMonogram: { color: colors.primary, fontSize: 11, fontWeight: "900" },
  galleryTitle: { color: colors.ink, fontSize: 12, fontWeight: "900" },
  gallerySub: { color: colors.muted, fontSize: 9, marginTop: 3 },

  // Section label + grouped rows
  sectionLabel: { color: colors.subtle, fontSize: 9, fontWeight: "900", letterSpacing: 0.8, marginTop: spacing.xl, marginBottom: spacing.sm, marginLeft: 2 },
  group: { borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: "hidden" },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowPressed: { backgroundColor: colors.infoSoft },
  rowIcon: { width: 36, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  rowSub: { color: colors.muted, fontSize: 8, marginTop: 3 },
  rowValue: { color: colors.muted, fontSize: 12, fontWeight: "900" },

  // Showcase
  sectionHeading: { marginTop: spacing.xl, marginBottom: spacing.sm },
  showcase: { gap: spacing.sm, paddingRight: spacing.lg },
  showcaseCar: { width: 132, borderRadius: radius.sm, overflow: "hidden", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  showcaseCanvas: { height: 112, width: "100%", backgroundColor: "#E9EBEE" },
  carCopy: { padding: spacing.sm },
  carTitle: { color: colors.text, fontSize: 11, fontWeight: "700" },
  carMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  emptySlot: { width: 132, minHeight: 141, borderWidth: 1, borderStyle: "dashed", borderColor: colors.subtle, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  emptyText: { color: colors.muted, fontSize: 9, fontWeight: "600", marginTop: spacing.sm },

  // Sign out + delete
  signOut: { height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.xl, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface },
  signOutText: { color: colors.danger, fontSize: 12, fontWeight: "900" },
  deleteAccountButton: { height: 44, marginTop: spacing.sm, alignItems: "center", justifyContent: "center" },
  deleteAccountText: { color: colors.muted, fontSize: 9, textDecorationLine: "underline" },

  // Delete modal
  deleteOverlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, backgroundColor: "rgba(0,0,0,0.62)" },
  deleteDialog: { width: "100%", maxWidth: 420, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.sm },
  deleteIcon: { width: 48, height: 48, alignSelf: "center", alignItems: "center", justifyContent: "center", borderRadius: 24, backgroundColor: "#FFF0F0" },
  deleteTitle: { marginTop: spacing.md, color: colors.ink, fontSize: 16, fontWeight: "900", textAlign: "center" },
  deleteMessage: { marginTop: spacing.sm, color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center" },
  deleteError: { marginTop: spacing.sm, color: colors.danger, fontSize: 9, textAlign: "center" },
  deleteActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  deleteCancel: { flex: 1, height: 46, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  deleteCancelText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  deleteConfirm: { flex: 1, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger },
  deleteConfirmDisabled: { opacity: 0.5 },
  deleteConfirmText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  deleteConfirmPrompt: { marginTop: spacing.md, color: colors.ink, fontSize: 10, textAlign: "center" },
  deleteConfirmInput: { marginTop: spacing.sm, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, textAlign: "center", fontSize: 12, fontWeight: "700" },
});
