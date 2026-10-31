import { isAdminRole } from '@/shared/roles';
import { GalleryBusinessOverview } from '@/components/gallery/GalleryBusinessOverview';
import { GARAGE_CONTEST_VOTE_MIN_LEVEL, GALLERY_CREATION_MIN_LEVEL, GALLERY_CREATION_MIN_SALES } from '@/shared/economyConfig';
import { GalleryIdentityMark } from '@/components/gallery/GalleryIdentityMark';
import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useSafeRouter } from "@/lib/navigation";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useIsFocused } from 'expo-router';
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { AppIcon, AppIconName } from "@/components/ui/AppIcon";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { BadgeChip } from "@/components/ui/BadgeChip";
import { colors, radius, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { levelProgressPercent } from "@/data/levels";
import { useMyActiveListingCounts } from "@/hooks/api";
import { useVehiclesByIds } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { useSettings } from "@/store/settings";
import { GuideTarget } from "@/components/tutorial/GuideTargets";
import { MAX_SHOWCASE_VEHICLES } from "@/shared/showcase";
import { BRAND_MARKET_MIN_LEVEL } from '@/shared/featureUnlocks';
import { TkTokenBalance } from '@/components/ui/TkTokenBalance';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useWeeklyMissions } from '@/hooks/api/useWeeklyMissions';
import { claimableBattlePassCount, claimableMissionCount } from '@/lib/rewardReadiness';
import { useMinuteNow } from '@/hooks/useClockRefresh';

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
  const router = useSafeRouter();
  const isFocused = useIsFocused();
  const player = usePlayerStore((state) => state.player);
  const preferredFontScale = useSettings((state) => state.fontScale);
  const { width, fontScale: systemFontScale } = useWindowDimensions();
  const compactLayout = width <= 360 || systemFontScale >= 1.3 || preferredFontScale >= 1.3;
  const refreshKey = useMinuteNow();
  const releaseFeatures = useQuery(api.releaseFeatures.publicState, isFocused ? {} : 'skip');
  const battlePass = useQuery(api.battlePass.status, isFocused ? { refreshKey } : 'skip');
  const weeklyMissions = useWeeklyMissions(isFocused);
  const missionReady = claimableMissionCount(weeklyMissions);
  const battlePassReady = claimableBattlePassCount(battlePass)
    + (battlePass?.active && !battlePass.checkedInToday ? 1 : 0);

  const vehicles = useVehiclesByIds(player.showcaseVehicleIds);
  const levelProgress = levelProgressPercent(player.xp, player.level);
  const showcaseVehicles = player.showcaseVehicleIds
    .slice(0, MAX_SHOWCASE_VEHICLES)
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const ownedCount = player.ownedVehicleCount;
  const totalActiveListings = useMyActiveListingCounts()?.total;
  const showcaseSlots = MAX_SHOWCASE_VEHICLES;

  const stats = [
    { value: player.stats.purchaseCount.toString(), label: "Alış" },
    { value: player.stats.saleCount.toString(), label: "Satış" },
    { value: player.reputation.rating.toFixed(1), label: "İtibar" },
  ];

  return (
    <View style={styles.screen}>
      <MarketHeader title={player.gallery ? "Galerim" : "Profilim"} compact />
      <ScrollView
        contentContainerStyle={[styles.content, compactLayout && styles.contentCompact]}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
      >
        {/* ---- Markalı hero ---- */}
        <View style={[styles.hero, player.gallery && styles.galleryHero]}>
          <View style={styles.heroTop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={player.gallery ? "Galeri kimliğini düzenle" : "Avatar ve çerçeve seç"}
              onPress={() => router.push(player.gallery ? "/gallery/manage" : "/profile/appearance")}
              style={styles.avatarButton}
            >
              {player.gallery ? <GalleryIdentityMark name={player.gallery.name} logoText={player.gallery.logoText} size={48} /> : <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={64} />}
              <View style={styles.avatarEditBadge}>
                <AppIcon name="settings" size={10} color={colors.ink} />
              </View>
            </Pressable>
            {player.gallery ? <Pressable accessibilityRole="button" accessibilityLabel="Avatar, rozet ve çerçeve seç" onPress={() => router.push('/profile/appearance')} style={styles.galleryAvatarButton}>
              <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={48} />
            </Pressable> : null}
            <View style={styles.heroCopy}>
              <Text style={styles.heroName} numberOfLines={1}>{player.gallery?.name ?? player.displayName}</Text>
              <Text style={styles.heroHandle} numberOfLines={1}>{player.gallery ? "Galeri" : `@${player.username}`} · {player.city}</Text>
              <View style={styles.heroTags}>
                <View style={styles.levelPill}>
                  <Text style={styles.levelPillText}>Sv {player.level} · {player.levelTitle}</Text>
                </View>
                <BadgeChip badgeId={player.equippedBadgeId} />
              </View>
            </View>
          </View>

          <View style={styles.heroRatingRow}>
            <Text style={styles.heroStar}>★</Text>
            <Text style={styles.heroRating}>{player.reputation.rating.toFixed(1)}</Text>
            <Text style={styles.heroRatingCount}>· {player.reputation.reviewCount} değerlendirme</Text>
          </View>

          <View style={styles.balanceRow}>
            <Text style={styles.balanceLabel}>{player.gallery ? "KULLANILABİLİR İŞLETME BAKİYESİ" : "KULLANILABİLİR BAKİYE"}</Text>
            <Text style={styles.balanceValue}>{formatPrice(player.balance)}</Text>
          </View>
          <View style={styles.balanceRow}><Text style={styles.balanceLabel}>BLOKELİ PARA</Text><Text style={styles.balanceValue}>{formatPrice(player.blockedBalance ?? 0)}</Text></View>
          <View style={styles.balanceRow}><Text style={styles.balanceLabel}>TOPLAM PARA</Text><Text style={styles.balanceValue}>{formatPrice(player.balance + (player.blockedBalance ?? 0))}</Text></View>
          <TkTokenBalance enabled={isFocused} variant="profile" />

          {/* Hızlı sekmeler */}
          {!player.gallery ? <View style={styles.quickTabs}>
            <QuickTab value={ownedCount} label={player.gallery ? "Araç Stoku" : "Garajım"} onPress={() => router.push("/inventory")} />
            <QuickTab value={totalActiveListings ?? '—'} label="İlanlarım" onPress={() => router.push("/my-listings")} border />
            <QuickTab
              value={player.followerCount}
              label="Takipçi"
              onPress={() => router.push(`/player-connections/${player.id}?tab=followers`)}
            />
          </View> : null}
        </View>

        {/* ---- İşletme veya bireysel ilerleme ---- */}
        {player.gallery ? <GalleryBusinessOverview ownedCount={ownedCount} listingCount={totalActiveListings} /> : <Pressable accessibilityRole="button" accessibilityLabel="Seviye ve XP detaylarını aç" onPress={() => router.push("/profile/level")} style={styles.levelCard}>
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
        </Pressable>}

        {!player.gallery ? <>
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
          <View style={[styles.financeCard, compactLayout && styles.financeCardCompact]}>
            <FinanceItem label="Toplam işlem hacmi" value={formatPrice(player.stats.totalTradeVolume)} />
            <View style={[styles.financeDivider, compactLayout && styles.financeDividerCompact]} />
            <FinanceItem
              label="Toplam Kâr / Zarar"
              value={formatPrice(player.stats.totalProfit)}
              tone={player.stats.totalProfit < 0 ? "negative" : "positive"}
            />
          </View>
        </GuideTarget>

        </> : null}

        {/* ---- Galeri kartı ---- */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={player.gallery ? "Galerimi aç" : "Galeri kur"}
          onPress={() => router.push(player.gallery ? `/gallery/${player.id}` : "/gallery/manage")}
          style={styles.galleryLink}
        >
          <View style={styles.galleryIcon}><Text style={styles.galleryMonogram}>{player.gallery?.logoText ?? "SS"}</Text></View>
          <View style={styles.rowCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.galleryTitle}>{player.gallery ? "Galerimi ziyaret et" : "Kendi galerini kur"}</Text>


            </View>
            <Text style={styles.gallerySub}>
              {player.gallery
                ? "Galerinin ziyaretçilere görünen hali"
                : player.level >= GALLERY_CREATION_MIN_LEVEL && player.stats.successfulSaleCount >= GALLERY_CREATION_MIN_SALES
                  ? "Galeri adı, vitrin ve sosyal kimlik oluştur"
                  : `Seviye ${player.level}/${GALLERY_CREATION_MIN_LEVEL} · Satış ${player.stats.successfulSaleCount}/${GALLERY_CREATION_MIN_SALES}`}
            </Text>
          </View>
          <AppIcon name={player.gallery || (player.level >= GALLERY_CREATION_MIN_LEVEL && player.stats.successfulSaleCount >= GALLERY_CREATION_MIN_SALES) ? "right" : "lock"} size={15} color={colors.subtle} />
        </Pressable>

        {/* ---- Araç Vitrinim ---- */}
        <SectionHeading
          title={player.gallery ? "Galeri Vitrini" : "Araç Vitrinim"}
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
            <Pressable accessibilityRole="button" accessibilityLabel="Vitrine araç ekle" key={`empty-${index}`} style={styles.emptySlot} onPress={() => router.push("/profile/showcase")}>
              <AppIcon name="add" size={21} color={colors.subtle} />
              <Text style={styles.emptyText}>Araç ekle</Text>
            </Pressable>
          ))}
        </ScrollView>

        {player.gallery ? <>
          <SectionLabel>GALERİ YÖNETİMİ</SectionLabel>
          <View style={styles.group}>
            <Row icon="dashboard" tone="blue" title="Raporlar ve kontrol merkezi" onPress={() => router.push("/gallery/dashboard")} />
            <Row icon="building" tone="gold" title="Galeri kimliği ve görünümü" onPress={() => router.push("/gallery/manage")} />
            <Row icon="crown" tone="purple" title="Seviye ve kazanımlar" onPress={() => router.push('/profile/level')} />
            <Row icon="profile" tone="purple" title="Takipçiler" value={String(player.followerCount)} onPress={() => router.push(`/player-connections/${player.id}?tab=followers`)} last />
          </View>
          <GuideTarget id="profile.inventory">
            <View style={[styles.financeCard, compactLayout && styles.financeCardCompact]}>
              <FinanceItem label="Toplam işlem hacmi" value={formatPrice(player.stats.totalTradeVolume)} />
              <View style={[styles.financeDivider, compactLayout && styles.financeDividerCompact]} />
              <FinanceItem label="Toplam Kâr / Zarar" value={formatPrice(player.stats.totalProfit)} tone={player.stats.totalProfit < 0 ? "negative" : "positive"} />
            </View>
          </GuideTarget>
        </> : null}

        {/* ---- Gruplu listeler ---- */}
        <SectionLabel>{player.gallery ? "STOK & İŞLEMLER" : "ARAÇLARIM"}</SectionLabel>
        <View style={styles.group}>
          {player.level >= BRAND_MARKET_MIN_LEVEL ? <Row icon="chartUp" tone="green" title="Borsa Portföyüm" onPress={() => router.push("/market/portfolio" as never)} /> : null}
          <Row icon="rare" tone="purple" title="Koleksiyonlar" onPress={() => router.push("/collections")} />
          <Row icon="document" tone="blue" title="İşlem Geçmişi" onPress={() => router.push("/transaction-history" as never)} last />
        </View>

        {(!player.gallery || player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL) ? <>
          <SectionLabel>{player.gallery ? "GALERİ HEDEFLERİ" : "OYUN & İLERLEME"}</SectionLabel>
          <View style={styles.group}>
            {!player.gallery ? <Row icon="verified" tone="green" title="Görevler" badge={missionReady} onPress={() => router.push("/missions")} /> : null}
            {!player.gallery && releaseFeatures?.battlePass ? <Row icon="crown" tone="gold" title="Battle Pass" badge={battlePassReady} onPress={() => router.push('/battle-pass' as never)} /> : null}
            {!player.gallery ? <Row icon="chartUp" tone="blue" title="Liderlik Tablosu" onPress={() => router.push("/leaderboard" as never)} /> : null}
            {player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL ? <Row icon="trophy" tone="gold" title="Garaj Yarışması" onPress={() => router.push("/garage-contest")} last /> : null}
          </View>
        </> : null}

        <SectionLabel>TOPLULUK</SectionLabel>
        <View style={styles.group}>
          <Row icon="map" tone="blue" title="Şehirler Galeri" onPress={() => router.push("/gallery/district")} />
          <Row icon="building" tone="purple" title="Galeriler" onPress={() => router.push("/galleries")} />
          <Row icon="profile" tone="blue" title={isAdminRole(player.role) ? "Oyuncular" : "Arkadaş ara"} onPress={() => router.push("/players")} />
          <Row icon="star" tone="orange" title="Değerlendirmeler" onPress={() => router.push("/reviews")} last />
        </View>

        <SectionLabel>HESAP</SectionLabel>
        <View style={styles.group}>
          <Row icon="settings" tone="blue" title="Ayarlar" onPress={() => router.push("/settings" as never)} last={player.role === "player"} />
          {player.role !== "player" ? (
            <>
              <Row icon="shield" tone="red" title="Yönetici Girişi" onPress={() => router.push("/admin/access" as never)} last />
            </>
          ) : null}
        </View>

      </ScrollView>
    </View>
  );
}

function QuickTab({ value, label, onPress, border }: { value: number | string; label: string; onPress: () => void; border?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} aç`} onPress={onPress} style={[styles.quickTab, border && styles.quickTabBorder]}>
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

function Row({ icon, tone, title, value, badge = 0, onPress, last }: { icon: AppIconName; tone: keyof typeof TONE; title: string; value?: string; badge?: number; onPress: () => void; last?: boolean }) {
  const t = TONE[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${title}, ${badge} hazır` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && styles.rowPressed]}
    >
      <View style={[styles.rowIcon, { backgroundColor: t.bg }]}><AppIcon name={icon} size={18} color={t.fg} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {badge > 0 ? <View style={styles.readyBadge}><Text style={styles.readyBadgeText}>{badge}</Text></View> : null}
      <AppIcon name="right" size={15} color={colors.subtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  contentCompact: { paddingHorizontal: spacing.md },
  readyBadge: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#D69B16', alignItems: 'center', justifyContent: 'center' },
  readyBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },

  // Hero
  galleryHero: { padding: spacing.md, borderWidth: 1 },
  galleryAvatarButton: { alignItems: 'center', justifyContent: 'center' },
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
  levelRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm, flexWrap: "wrap" },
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
  financeCardCompact: { flexDirection: "column" },
  financeDivider: { width: 1, backgroundColor: colors.border },
  financeDividerCompact: { width: "100%", height: 1 },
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
  sectionLabel: { color: colors.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.8, marginTop: spacing.xl, marginBottom: spacing.sm, marginLeft: 2 },
  group: { borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: "hidden" },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowPressed: { backgroundColor: colors.infoSoft },
  rowIcon: { width: 36, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" },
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

});
