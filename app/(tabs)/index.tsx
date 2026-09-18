import { EmergencyListings } from "@/components/ui/EmergencyListings";
import { useSafeRouter } from "@/lib/navigation";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMinuteNow } from "@/hooks/useClockRefresh";
import { isListingPromoted } from "@/lib/promotion";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";

import { AppIcon } from "@/components/ui/AppIcon";
import { MarketHeader } from "@/components/ui/MarketHeader";
import {
  MixedShowcaseCard,
  MixedShowcaseItem,
} from "@/components/ui/MixedShowcaseCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { LiveTicker } from "@/components/ui/LiveTicker";
import { AnnouncementBanner } from "@/components/ui/AnnouncementBanner";
import { colors, spacing } from "@/constants/theme";
import { marketCategories } from "@/data/categories";
import { formatPrice } from "@/data/mock";
import { usePreviousGarageContestWinner } from "@/hooks/api";
import { useMarketActivity } from "@/hooks/useMarketActivity";
import { useMarketCategorySummary, usePromotedListings, useRecommendedListings, useScrapShowcaseListings } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";

const categories = marketCategories.filter((category) => category.id !== "all");
const departments = [
  {
    id: "vehicle",
    label: "Vasıta",
    description: "Otomobil, motosiklet, deniz ve ticari araçlar",
    monogram: "VA",
    route: "/listings",
  },
  {
    id: "scrap",
    label: "Hurdalık",
    description: "Tamir edilmeyi bekleyen hasarlı araçlar",
    monogram: "HA",
    route: { pathname: "/listings", params: { category: "scrap" } },
  },
];

export default function HomeScreen() {
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const player = usePlayerStore((state) => state.player);
  // Ana sayfanın tamamı için 100 büyük ilan belgesi okumak yerine yalnızca
  // gerçekten gösterilecek promosyonları ve kategori dengeli örneklemi al.
  const promotedListings = usePromotedListings();
  const recommendedListings = useRecommendedListings(0).items;
  const scrapShowcase = useScrapShowcaseListings();
  const listings = [...new Map(
    [...promotedListings, ...recommendedListings].map((listing) => [listing.id, listing]),
  ).values()];
  const marketCategorySummary = useMarketCategorySummary();
  const marketActivity = useMarketActivity();
  const previousGarageWinner = usePreviousGarageContestWinner();
  const promotionNow = useMinuteNow();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    { vehicle: true },
  );

  const tickerItems = marketActivity.length
    ? marketActivity
        .slice(0, 8)
        .map((activity) => ({
          id: activity.id,
          label: `${activity.accent} · ${activity.text}`,
          price: activity.price,
          path: `/vehicle/${activity.vehicleId}` as const,
        }))
    : listings
        .slice(0, 8)
        .map((listing) => ({
          id: `ticker-${listing.id}`,
          label: `YENİ İLAN · ${listing.brand} ${listing.model} ${listing.trim}`,
          price: listing.price,
          path: `/listing/${listing.id}` as const,
        }));
  const vehicleShowcase = promotedListings
    .filter((listing) => isListingPromoted(listing, promotionNow))
    .slice(0, 8);
  const mixedShowcase: MixedShowcaseItem[] = vehicleShowcase.map((listing) => ({
    kind: "vehicle",
    id: `vehicle-${listing.id}`,
    listing,
  }));
  const mixedScrapShowcase: MixedShowcaseItem[] = scrapShowcase.map((listing) => ({
    kind: "vehicle",
    id: `scrap-${listing.id}`,
    listing,
  }));

  const drawerGroups = [
    {
      id: "vehicle",
      label: "Vasıta",
      monogram: "VA",
      count: marketCategorySummary.total,
      allLabel: "Tüm Vasıta İlanları",
      allRoute: "/listings",
      items: categories.map((category) => ({
        id: category.id,
        label: category.label,
        count: marketCategorySummary.categories
          .filter((row) => (row.category ?? "automobile") === category.id)
          .reduce((sum, row) => sum + row.count, 0),
        route: { pathname: "/listings", params: { category: category.id } },
      })),
    },
  ];
  const openSearch = () => {
    if (searchQuery.trim().toUpperCase().startsWith('SSO-')) {
      router.push({ pathname: "/vehicle/search", params: { q: searchQuery.trim().toUpperCase() } });
    } else {
      router.push({ pathname: "/search", params: { q: searchQuery } });
    }
  };
  const navigateFromDrawer = (route: any) => {
    setCategoryDrawerOpen(false);
    router.push(route);
  };

  return (
    <View style={styles.screen}>
      <MarketHeader brandOnly />
      <LiveTicker
        items={tickerItems}
        onPressLabel={() => router.push("/activity")}
        onPressItem={(item) => router.push(item.path as any)}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Yönetici duyurusu / yol haritası oylaması: her oyuncunun en üstünde. */}
        <AnnouncementBanner />
        <View style={styles.searchRow}>
          <Pressable
            accessibilityLabel="Sol kategori panelini aç"
            onPress={() => setCategoryDrawerOpen(true)}
            style={styles.categoryMenu}
          >
            <AppIcon name="menu" size={18} color={colors.surface} />
            <Text style={styles.categoryMenuText}>KATEGORİLER</Text>
          </Pressable>
          <View style={styles.search}>
            <AppIcon name="search" size={17} color={colors.muted} />
            <TextInput
              accessibilityLabel="Ana sayfa akıllı ilan veya oyuncu araması"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={openSearch}
              placeholder="Marka, model, şehir veya @kullanıcı"
              placeholderTextColor={colors.subtle}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
            />
            <Pressable
              accessibilityLabel="İlan veya oyuncu ara"
              onPress={openSearch}
              style={styles.searchButton}
            >
              <Text style={styles.searchButtonText}>ARA</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.accountStrip}>
          <View style={styles.accountBlock}>
            <Text style={styles.stripLabel}>BAKİYE</Text>
            <Text style={styles.stripValue}>{formatPrice(player.balance)}</Text>
          </View>
          <View style={styles.stripDivider} />
          <View style={styles.levelBlock}>
            <Text style={styles.stripLabel}>HESAP SEVİYESİ</Text>
            <Text style={styles.levelValue}>
              Seviye {player.level} · {player.levelTitle}
            </Text>
          </View>
        </View>

        <EmergencyListings />

        <SectionHeading
          title="Öne Çıkan İlanlar"
          subtitle="Yeni ve dikkat çeken araçlar"
          actionLabel="Tümünü Gör"
          onAction={() => router.push("/listings")}
          style={styles.sectionHeader}
        />
        {mixedShowcase.length > 0 ? (
          <View style={styles.showcaseGrid}>
            {mixedShowcase.map((item) => (
              <View key={item.id} style={styles.showcaseItem}>
                <MixedShowcaseCard
                  item={item}
                  onPress={() => router.push(`/listing/${item.listing.id}`)}
                />
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.intro, { marginTop: 0, marginHorizontal: spacing.lg }]}>
            <Text style={styles.introText}>Şu an öne çıkan satılık ilan bulunmuyor.</Text>
          </View>
        )}

        <SectionHeading
          title="Hurdalıktaki Araçlar"
          subtitle="Tamir edilmeyi bekleyen ucuz hasarlı araçlar"
          actionLabel="Tümünü Gör"
          onAction={() => router.push({ pathname: "/listings", params: { category: "scrap" } })}
          style={styles.sectionHeader}
        />
        {mixedScrapShowcase.length > 0 ? (
          <View style={styles.showcaseGrid}>
            {mixedScrapShowcase.map((item) => (
              <View key={item.id} style={styles.showcaseItem}>
                <MixedShowcaseCard
                  item={item}
                  onPress={() => router.push(`/listing/${item.listing.id}`)}
                />
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.intro, { marginTop: 0, marginHorizontal: spacing.lg }]}>
            <Text style={styles.introText}>Şu an hurdalıkta satılık araç bulunmuyor.</Text>
          </View>
        )}

        <SectionHeading
          title="Vasıta Pazarı"
          subtitle="Kategori seçerek ilanları daralt"
          actionLabel="Tümünü Gör"
          onAction={() => router.push("/listings")}
          style={styles.sectionHeader}
        />
        <View style={styles.departmentGrid}>
          {departments.map((department) => (
            <Pressable
              accessibilityLabel={`${department.label} bölümünü aç`}
              key={department.id}
              onPress={() => router.push(department.route as any)}
              style={styles.department}
            >
              <View style={styles.departmentMark}>
                <Text style={styles.departmentMonogram}>
                  {department.monogram}
                </Text>
              </View>
              <View style={styles.departmentCopy}>
                <Text style={styles.departmentName}>{department.label}</Text>
                <Text style={styles.departmentMeta} numberOfLines={2}>
                  {department.description}
                </Text>
              </View>
              <AppIcon name="right" size={14} color={colors.subtle} />
            </Pressable>
          ))}
        </View>

        <View style={styles.quickLinks}>
          <Pressable
            accessibilityLabel="Nadir araç koleksiyonunu aç"
            onPress={() => router.push("/collections")}
            style={styles.quickLink}
          >
            <Text style={styles.quickLinkIcon}>◈</Text>
            <Text style={styles.quickLinkTitle}>Koleksiyon</Text>
            <Text style={styles.quickLinkMeta}>Nadir & tekil</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Galerileri keşfet"
            onPress={() => router.push("/galleries")}
            style={styles.quickLink}
          >
            <Text style={styles.quickLinkIcon}>♛</Text>
            <Text style={styles.quickLinkTitle}>Galeriler</Text>
            <Text style={styles.quickLinkMeta}>Keşfet & takip</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityLabel="Haftanın galerisi oylamasını aç"
          onPress={() => router.push("/garage-contest")}
          style={styles.weeklyGarage}
        >
          <View style={styles.crown}>
            <Text style={styles.crownText}>♛</Text>
          </View>
          <View style={styles.weeklyCopy}>
            <Text style={styles.weeklyEyebrow}>HAFTANIN GALERİSİ</Text>
            <Text style={styles.weeklyTitle}>
              {previousGarageWinner?.galleryName ??
                "İlk kazananlar belirleniyor"}
            </Text>
            <Text style={styles.weeklyMeta}>
              {previousGarageWinner
                ? `${previousGarageWinner.voteCount} oy · Geçen haftanın birincisi`
                : "Oy ver · İlk 3 galeri ödül kazansın"}
            </Text>
          </View>
          <AppIcon name="right" size={15} color={colors.primaryDark} />
        </Pressable>
      </ScrollView>
      <Modal
        visible={categoryDrawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryDrawerOpen(false)}
      >
        <View style={styles.drawerLayer}>
          <View style={styles.drawer}>
            <View style={[styles.drawerHeader, { paddingTop: insets.top + spacing.sm }]}>
              <View style={styles.drawerHeaderCopy}>
                <Text style={styles.drawerTitle}>Tüm Kategoriler</Text>
                <Text style={styles.drawerSubtitle}>
                  İlan pazarında bölüm seçin
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Sol kategori panelini kapat"
                onPress={() => setCategoryDrawerOpen(false)}
                style={styles.drawerClose}
              >
                <AppIcon name="back" size={20} color={colors.surface} />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.drawerContent}
              showsVerticalScrollIndicator={false}
            >
              {drawerGroups.map((group) => {
                const expanded = Boolean(expandedGroups[group.id]);
                return (
                  <View key={group.id} style={styles.drawerGroup}>
                    <Pressable
                      accessibilityLabel={`${group.label} alt kategorilerini ${expanded ? "kapat" : "aç"}`}
                      onPress={() =>
                        setExpandedGroups((current) => ({
                          ...current,
                          [group.id]: !expanded,
                        }))
                      }
                      style={styles.drawerGroupHeader}
                    >
                      <View style={styles.drawerGroupMark}>
                        <Text style={styles.drawerGroupMonogram}>
                          {group.monogram}
                        </Text>
                      </View>
                      <Text style={styles.drawerGroupTitle}>{group.label}</Text>
                      <Text style={styles.drawerGroupCount}>{group.count}</Text>
                      <AppIcon
                        name={expanded ? "down" : "right"}
                        size={15}
                        color={colors.brandBlue}
                      />
                    </Pressable>
                    {expanded ? (
                      <View style={styles.drawerItems}>
                        <Pressable
                          accessibilityLabel={group.allLabel}
                          onPress={() => navigateFromDrawer(group.allRoute)}
                          style={[styles.drawerItem, styles.drawerAllItem]}
                        >
                          <Text
                            style={[
                              styles.drawerItemText,
                              styles.drawerAllText,
                            ]}
                          >
                            {group.allLabel}
                          </Text>
                          <AppIcon
                            name="right"
                            size={12}
                            color={colors.brandBlue}
                          />
                        </Pressable>
                        {group.items.map((item) => (
                          <Pressable
                            accessibilityLabel={`${item.label} kategorisine git`}
                            key={item.id}
                            onPress={() => navigateFromDrawer(item.route)}
                            style={styles.drawerItem}
                          >
                            <Text style={styles.drawerItemText}>
                              {item.label}
                            </Text>
                            <Text style={styles.drawerItemCount}>
                              {item.count}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          </View>
          <Pressable
            accessibilityLabel="Kategori paneli dışını kapat"
            onPress={() => setCategoryDrawerOpen(false)}
            style={styles.drawerScrim}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 100 },
  ticker: {
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
    overflow: "hidden",
  },
  tickerLabel: {
    height: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    backgroundColor: colors.primary,
  },
  tickerDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 4,
    backgroundColor: colors.danger,
  },
  tickerLabelText: {
    color: colors.ink,
    fontSize: 6,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  tickerTrack: { alignItems: "center" },
  tickerItem: {
    width: 245,
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.sm,
  },
  tickerText: { flex: 1, color: colors.text, fontSize: 7, fontWeight: "700" },
  tickerPrice: {
    color: colors.brandBlue,
    fontSize: 7,
    fontWeight: "900",
    marginLeft: 5,
  },
  tickerBullet: {
    color: colors.primaryDark,
    fontSize: 8,
    paddingHorizontal: 7,
  },
  searchRow: {
    flexDirection: "row",
    gap: spacing.sm,
    margin: spacing.lg,
    marginBottom: 0,
  },
  categoryMenu: {
    width: 88,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    backgroundColor: colors.brandBlue,
  },
  categoryMenuText: {
    color: colors.surface,
    fontSize: 6,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  search: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.md,
    borderWidth: 1,
    borderColor: "#BFC2C4",
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 10,
  },
  searchButton: {
    width: 48,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
  },
  searchButtonText: {
    color: colors.surface,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  accountStrip: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  accountBlock: { flex: 1 },
  levelBlock: { flex: 1.05, paddingLeft: spacing.md },
  levelTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  stripDivider: { width: 1, height: 34, backgroundColor: colors.border },
  stripLabel: {
    color: colors.subtle,
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  stripValue: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 4,
  },
  levelValue: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 4,
  },
  sectionHeader: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  departmentGrid: {
    marginHorizontal: spacing.lg,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  department: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  departmentMark: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  departmentMonogram: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "900",
  },
  departmentCopy: { flex: 1, marginLeft: spacing.md },
  departmentName: { color: colors.ink, fontSize: 11, fontWeight: "900" },
  departmentMeta: {
    color: colors.muted,
    fontSize: 7,
    lineHeight: 10,
    marginTop: 4,
  },
  quickLinks: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },
  quickLink: {
    flex: 1,
    minHeight: 64,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quickLinkIcon: { fontSize: 18, color: colors.brandBlue },
  quickLinkTitle: {
    color: colors.ink,
    fontSize: 9,
    fontWeight: "900",
    marginTop: 5,
  },
  quickLinkMeta: { color: colors.subtle, fontSize: 6, marginTop: 2 },
  weeklyGarage: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
  },
  crown: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  crownText: { color: colors.primary, fontSize: 19 },
  weeklyCopy: { flex: 1, marginLeft: spacing.md },
  weeklyEyebrow: {
    color: colors.primaryDark,
    fontSize: 6,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  weeklyTitle: {
    color: colors.ink,
    fontSize: 10,
    fontWeight: "900",
    marginTop: 3,
  },
  weeklyMeta: { color: colors.muted, fontSize: 7, marginTop: 3 },
  showcaseGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
  },
  showcaseItem: { width: "48.7%" },
  drawerLayer: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "rgba(0,0,0,0.52)",
  },
  drawer: { width: "86%", maxWidth: 410, backgroundColor: "#F3F3F3" },
  drawerScrim: { flex: 1 },
  drawerHeader: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
    backgroundColor: "#2D2D2D",
  },
  drawerHeaderCopy: { flex: 1 },
  drawerTitle: { color: colors.surface, fontSize: 15, fontWeight: "900" },
  drawerSubtitle: { color: "#BDBDBD", fontSize: 7, marginTop: 3 },
  drawerClose: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerContent: { paddingBottom: 70 },
  drawerGroup: {
    marginTop: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  drawerGroupHeader: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
  },
  drawerGroupMark: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  drawerGroupMonogram: {
    color: colors.brandBlue,
    fontSize: 7,
    fontWeight: "900",
  },
  drawerGroupTitle: {
    flex: 1,
    color: colors.ink,
    fontSize: 11,
    fontWeight: "900",
    marginLeft: spacing.md,
  },
  drawerGroupCount: {
    color: colors.subtle,
    fontSize: 7,
    marginRight: spacing.sm,
  },
  drawerItems: {
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  drawerItem: {
    minHeight: 37,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 57,
    paddingRight: spacing.lg,
  },
  drawerAllItem: { backgroundColor: "#F6F8F9" },
  drawerItemText: {
    flex: 1,
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "700",
  },
  drawerAllText: { color: colors.ink, fontWeight: "900" },
  drawerItemCount: { color: colors.subtle, fontSize: 7 },
  intro: { padding: spacing.lg, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, minHeight: 64 },
  introText: { color: colors.muted, fontSize: 11, textAlign: 'center' as const },
});
