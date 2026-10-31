import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ModalDrawerFrame } from '@/components/ui/ModalDrawerFrame';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { GARAGE_CONTEST_VOTE_MIN_LEVEL } from '@/shared/economyConfig';
import { HomeShortcutRail } from "@/components/ui/HomeShortcutRail";
import { AuctionShowcase } from "@/components/ui/AuctionShowcase";
import { BrandMarketTeaser } from "@/components/ui/BrandMarketTeaser";
import { useSafeRouter } from "@/lib/navigation";
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from "expo-router";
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
import { useShowcaseListings } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { BRAND_MARKET_MIN_LEVEL } from '@/shared/featureUnlocks';
import { minuteMarketDisplayQuote } from '@/shared/brandMarketDisplay';
import { useActivityReminders } from '@/hooks/useActivityReminders';
import { TkTokenBalance } from '@/components/ui/TkTokenBalance';
import { ActivityNudge } from '@/components/ui/ActivityNudge';

const categories = marketCategories.filter((category) => category.id !== "all");

function HomeSearchRow({ onOpenCategories }: { onOpenCategories: () => void }) {
  const router = useSafeRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const openSearch = () => {
    const query = searchQuery.trim();
    if (query.toUpperCase().startsWith('SSO-')) {
      router.push({ pathname: "/vehicle/search", params: { q: query.toUpperCase() } });
    } else {
      router.push({ pathname: "/search", params: { q: searchQuery } });
    }
  };

  return <View style={styles.searchRow}>
    <Pressable accessibilityLabel="Kategorileri aç" onPress={onOpenCategories} style={styles.categoryMenu}>
      <AppIcon name="menu" size={18} color={colors.surface} />
      <Text numberOfLines={1} style={styles.categoryMenuText}>KATEGORİ</Text>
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
      <Pressable accessibilityLabel="İlan veya oyuncu ara" onPress={openSearch} style={styles.searchButton}>
        <Text style={styles.searchButtonText}>ARA</Text>
      </Pressable>
    </View>
  </View>;
}

export default function HomeScreen() {
  const router = useSafeRouter();
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollView>(null);
  const [scrolledAway, setScrolledAway] = useState(false);
  const [secondaryReady, setSecondaryReady] = useState(false);
  useEffect(() => {
    if (!isFocused) {
      setSecondaryReady(false);
      return;
    }
    const timer = setTimeout(() => setSecondaryReady(true), 250);
    return () => clearTimeout(timer);
  }, [isFocused]);
  const player = usePlayerStore((state) => state.player);
  const brandMarketUnlocked = player.level >= BRAND_MARKET_MIN_LEVEL;
  const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    { vehicle: true },
  );
  const promotedState = useShowcaseListings('promoted', isFocused);
  const scrapState = useShowcaseListings('scrap', isFocused && secondaryReady);
  const promotedListings = promotedState.items;
  const scrapShowcase = scrapState.items.slice(0, 8);
  const brandMarket = useQuery(api.brandMarket.board, isFocused && secondaryReady && brandMarketUnlocked ? { includeNews: false } : 'skip');
  const previousGarageWinner = usePreviousGarageContestWinner(isFocused && secondaryReady && player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL);
  const promotionNow = useMinuteNow();
  const activityReminder = useActivityReminders(isFocused && secondaryReady, player.level, promotionNow);

  const tickerItems = [...(brandMarket?.markets ?? [])]
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.brand.localeCompare(b.brand, 'tr'))
    .map((row) => {
      const quote = minuteMarketDisplayQuote({ brand: row.brand, price: row.price,
        previousClose: row.previousClose, updatedAt: row.updatedAt, now: promotionNow });
      return { id: row.brand, label: `${row.favorite ? '★ ' : ''}${row.brand}`,
        price: quote.price, changePercent: quote.changePercent,
        path: `/market/${encodeURIComponent(row.brand)}` };
    });
  const hasFavoriteBrand = brandMarket?.markets.some((row) => row.favorite) ?? false;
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
      allLabel: "Tüm Vasıta İlanları",
      allRoute: "/listings",
      items: categories.map((category) => ({
        id: category.id,
        label: category.label,
        route: { pathname: "/listings", params: { category: category.id } },
      })),
    },
  ];
  const navigateFromDrawer = (route: any) => {
    setCategoryDrawerOpen(false);
    router.push(route);
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding" automaticOffset>
      <MarketHeader brandOnly />
      {brandMarketUnlocked ? <LiveTicker
        items={tickerItems}
        onPressLabel={() => router.push("/market" as never)}
        onPressItem={(item) => router.push(item.path as any)}
      /> : null}
      <ScrollView
        ref={scrollRef}
        onScroll={(event) => setScrolledAway(event.nativeEvent.contentOffset.y > 420)}
        scrollEventThrottle={500}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Yönetici duyurusu / yol haritası oylaması: her oyuncunun en üstünde. */}
        <AnnouncementBanner enabled={isFocused} />
        <HomeSearchRow onOpenCategories={() => setCategoryDrawerOpen(true)} />

        <View style={styles.accountStrip}>
          <View style={styles.accountBlock}>
            <Text style={styles.stripLabel}>{player.gallery ? "İŞLETME BAKİYESİ" : "BAKİYE"}</Text>
            <Text style={styles.stripValue}>{formatPrice(player.balance)}</Text>
          </View>
          <View style={styles.stripDivider} />
          <View style={styles.levelBlock}>
            <Text style={styles.stripLabel}>{player.gallery ? "GALERİ" : "HESAP SEVİYESİ"}</Text>
            <Text style={styles.levelValue}>
              {player.gallery ? `${player.gallery.name} · Kademe ${player.gallery.benefits?.tier ?? 1}` : `Seviye ${player.level} · ${player.levelTitle}`}
            </Text>
          </View>
        </View>
        <TkTokenBalance enabled={isFocused} variant="home" />

        <AuctionShowcase enabled={isFocused && secondaryReady} />
        {brandMarketUnlocked && hasFavoriteBrand ? (
          <BrandMarketTeaser enabled={isFocused && secondaryReady} />
        ) : null}

        <SectionHeading
          title="Öne Çıkan İlanlar"
          subtitle="Yeni ve dikkat çeken araçlar"
          actionLabel="Tümünü Gör"
          onAction={() => router.push("/featured-listings")}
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
            <Text style={styles.introText}>{promotedState.isLoading ? 'Öne çıkan ilanlar yükleniyor…' : promotedState.canLoadMore ? 'Diğer öne çıkan ilanlar için Tümünü Gör’e dokun.' : 'Şu an öne çıkan satılık ilan bulunmuyor.'}</Text>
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
            <Text style={styles.introText}>{scrapState.isLoading ? 'Hurdalıktaki araçlar yükleniyor…' : scrapState.canLoadMore ? 'Diğer hurdalık ilanları için Tümünü Gör’e dokun.' : 'Şu an hurdalıkta satılık araç bulunmuyor.'}</Text>
          </View>
        )}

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

        {player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL ? <Pressable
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
        </Pressable> : null}
      </ScrollView>
      <HomeShortcutRail enabled={isFocused && secondaryReady} activityCount={activityReminder.count} />
      <ActivityNudge
        enabled={isFocused && secondaryReady && !categoryDrawerOpen}
        playerId={player.id}
        scrolledAway={scrolledAway}
        quizPending={activityReminder.quizPending}
        duelPending={activityReminder.duelPending}
        onOpenPoll={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
        onOpenQuiz={() => router.push('/car-quiz')}
        onOpenDuel={() => router.push('/daily-duel')}
      />
      <Modal
        visible={categoryDrawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryDrawerOpen(false)}
      >
        <View style={styles.drawerLayer}>
          <ModalDrawerFrame style={styles.drawer}>
            <View style={[styles.drawerHeader, { paddingTop: spacing.sm }]}>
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
              contentContainerStyle={[styles.drawerContent, { paddingBottom: spacing.xl }]}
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
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          </ModalDrawerFrame>
          <Pressable
            accessibilityLabel="Kategori paneli dışını kapat"
            onPress={() => setCategoryDrawerOpen(false)}
            style={styles.drawerScrim}
          />
        </View>
      </Modal>
    </KeyboardAvoidingView>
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
  drawerItems: {
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  drawerItem: {
    minHeight: 44,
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
  intro: { padding: spacing.lg, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, minHeight: 64 },
  introText: { color: colors.muted, fontSize: 11, textAlign: 'center' as const },
});
