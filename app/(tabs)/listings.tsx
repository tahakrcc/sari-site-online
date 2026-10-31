import { ModalDrawerFrame } from '@/components/ui/ModalDrawerFrame';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useFocusEffect, useIsFocused, useLocalSearchParams, usePathname } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, StyleSheet, View, ViewToken } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { ListingCard } from '@/components/ui/ListingCard';
import { usePreviousGarageContestWinner } from '@/hooks/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { categoryMeta } from '@/data/categories';
import { vehicleCatalog } from '@/data/catalog';
import { usePaginatedListings, useActiveListingsCount, useFilteredListingsCount, useMarketAggregations, useGlobalSearchListings, usePromotedListingsState, useRecommendedListings } from '@/hooks/useMarketData';
import { Listing } from '@/types/market';
import { VehicleCategory } from '@/types/vehicle';
import { GuideTarget } from '@/components/tutorial/GuideTargets';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { allowedListingSort, mixRecommendedListings, orderListingFeed, reconcileRecommendedListingFeed, type ListingFeedSortMode } from '@/lib/listingFeedOrder';
import { districtsFor, formatLocation, provinces } from '@/data/locations';
import { matchesSmartSearch, normalizeSearchText } from '@/shared/search';
import { getFilterKeyboardLayout } from '@/lib/filterKeyboardLayout';
import {
  resolveListingScrollTarget,
  shouldShowListingScrollTop,
  type ListingScrollSnapshot,
} from '@/lib/listing-scroll-restoration';
import {
  applyListingRouteParams,
  createListingFeedSeed,
  emptyListingFilters,
  hasListingRouteParams,
  listingRouteSignature,
  type ListingFilters,
  type ListingRouteParams,
  useListingSession,
} from '@/store/listings';

import { usePlayerStore } from '@/store/player';
import { isAdminRole } from '@/shared/roles';

type AccordionKey = 'sort' | 'category' | 'brand' | 'model' | 'location' | 'price';
const sortOptions: { value: ListingFeedSortMode; label: string }[] = [
  { value: 'recommended', label: 'Önerilen' },
  { value: 'newest', label: 'En yeni' },
  { value: 'oldest', label: 'En eski' },
  { value: 'priceLow', label: 'En ucuzdan pahalıya' },
  { value: 'priceHigh', label: 'En pahalıdan ucuza' },
];
const sortLabel = (sort: ListingFeedSortMode) => sortOptions.find((option) => option.value === sort)?.label ?? 'Önerilen';
const queryFilters = (filters: ListingFilters) => ({
  category: filters.category === 'all' ? undefined : filters.category,
  brands: filters.brands.length > 0 ? filters.brands : undefined,
  models: filters.models.length > 0 ? filters.models : undefined,
  locationQuery: filters.locationQuery.trim().slice(0, 120) || undefined,
  minPrice: filters.minPrice ? parseInt(filters.minPrice, 10) : undefined,
  maxPrice: filters.maxPrice ? parseInt(filters.maxPrice, 10) : undefined,
});

export default function ListingsScreen() {
  const router = useSafeRouter();
  const canViewOldest = usePlayerStore((state) => isAdminRole(state.player.role));
  const visibleSortOptions = sortOptions.filter((option) => option.value !== 'oldest' || canViewOldest);
  const isFocused = useIsFocused();
  const pathname = usePathname();
  // Keep loaded pages alive while a listing is on top of this tab. Skipping
  // pagination here discards its cursors and shrinks the list on return.
  const keepListingFeed = isFocused || pathname.startsWith('/listing/');
  const listFocusedRef = useRef(isFocused);
  listFocusedRef.current = isFocused;
  const params = useLocalSearchParams<ListingRouteParams>();
  const totalActive = useActiveListingsCount(isFocused);
  const [initialSession] = useState(() => applyListingRouteParams(useListingSession.getState(), params));
  const [query, setQuery] = useState(initialSession.query.slice(0, 120));
  const deferredQuery = useDeferredValue(query);
  const isSearchActive = query.trim().length > 0;
  const [filters, setFilters] = useState<ListingFilters>(initialSession.filters);
  const [draft, setDraft] = useState<ListingFilters>(initialSession.filters);
  const [selectedSort, setSort] = useState<ListingFeedSortMode>(initialSession.sort);
  const [draftSort, setDraftSort] = useState<ListingFeedSortMode>(initialSession.sort);
  const sort = isSearchActive ? 'recommended' : allowedListingSort(selectedSort, canViewOldest);
  useEffect(() => {
    if (!canViewOldest) {
      setSort((value) => allowedListingSort(value, false));
      setDraftSort((value) => allowedListingSort(value, false));
    }
  }, [canViewOldest, selectedSort, draftSort]);
  const [debouncedDraft, setDebouncedDraft] = useState<ListingFilters>(initialSession.filters);
  const [feedSeed, setFeedSeed] = useState(initialSession.feedSeed);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [openSections, setOpenSections] = useState<AccordionKey[]>(['category']);
  const listRef = useRef<FlatList<Listing>>(null);
  const filterScrollRef = useRef<ScrollView>(null);
  const priceFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollOffsetRef = useRef(initialSession.scrollOffset);
  const anchorListingIdRef = useRef(initialSession.anchorListingId);
  const anchorIndexRef = useRef(initialSession.anchorIndex);
  const resultsRef = useRef<Listing[]>([]);
  const restorePendingRef = useRef(true);
  const restoreSnapshotRef = useRef<ListingScrollSnapshot>({
    scrollOffset: initialSession.scrollOffset,
    anchorListingId: initialSession.anchorListingId,
    anchorIndex: initialSession.anchorIndex,
  });
  const restoreRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoreRetryCountRef = useRef(0);
  const [showScrollTop, setShowScrollTop] = useState(() => shouldShowListingScrollTop(initialSession.scrollOffset));
  const routeSignatureRef = useRef(listingRouteSignature(params));
  const keyboardLayout = getFilterKeyboardLayout(Platform.OS);
  const clearConsumedRouteParams = useCallback(() => {
    router.setParams({
      category: undefined,
      q: undefined,
      brand: undefined,
      model: undefined,
      location: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      sort: undefined,
    });
  }, [router]);

  useEffect(() => {
    if (hasListingRouteParams(params)) {
      useListingSession.setState(initialSession);
      clearConsumedRouteParams();
    }
    // Yalnızca ilk açılış parametrelerini oturuma yazar; sonraki parametre
    // değişimleri aşağıdaki imza etkisinde ele alınır.
  }, [clearConsumedRouteParams, initialSession]);

  useEffect(() => {
    useListingSession.getState().saveView({ filters, query, sort, feedSeed });
  }, [feedSeed, filters, query, sort]);

  const routeSignature = listingRouteSignature(params);
  useEffect(() => {
    if (routeSignatureRef.current === routeSignature) return;
    routeSignatureRef.current = routeSignature;
    if (!hasListingRouteParams(params)) return;
    const next = useListingSession.getState().applyRoute(params);
    setFilters(next.filters);
    setDraft(next.filters);
    setDebouncedDraft(next.filters);
    setQuery(next.query.slice(0, 120));
    setSort(next.sort);
    setDraftSort(next.sort);
    setFeedSeed(next.feedSeed);
    setFilterOpen(false);
    setOpenSections(['category']);
    scrollOffsetRef.current = 0;
    anchorListingIdRef.current = undefined;
    anchorIndexRef.current = undefined;
    restoreSnapshotRef.current = { scrollOffset: 0 };
    setShowScrollTop(false);
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }));
    clearConsumedRouteParams();
  }, [clearConsumedRouteParams, routeSignature]);

  const initialNumItems = useListingSession((state) => state.initialNumItems);
  // Seller-separated pages can be empty even when a filtered brand has active
  // listings. Keep the mixed showcase only for the unfiltered market.
  const balancedFeed = !isSearchActive && sort === 'recommended' && !hasListingFilters(filters);
  const standardFeed = usePaginatedListings({ ...queryFilters(filters), sort }, initialNumItems, keepListingFeed && !isSearchActive && !balancedFeed);
  const playerFeed = usePaginatedListings({ ...queryFilters(filters), sort, sellerType: 'player' }, Math.max(12, Math.ceil(initialNumItems * 0.75)), keepListingFeed && balancedFeed);
  const systemFeed = usePaginatedListings({ ...queryFilters(filters), sort, sellerType: 'system' }, Math.max(6, Math.ceil(initialNumItems * 0.25)), keepListingFeed && balancedFeed);
  const listingFeed = balancedFeed ? {
    items: [...playerFeed.items, ...systemFeed.items],
    status: playerFeed.canLoadMore || systemFeed.canLoadMore ? 'CanLoadMore' : playerFeed.isLoadingFirst || systemFeed.isLoadingFirst ? 'LoadingFirstPage' : 'Exhausted',
    isLoadingFirst: playerFeed.isLoadingFirst || systemFeed.isLoadingFirst,
    isLoadingMore: playerFeed.isLoadingMore || systemFeed.isLoadingMore,
    canLoadMore: playerFeed.canLoadMore || systemFeed.canLoadMore,
    loadMore: (count: number) => {
      if (playerFeed.canLoadMore && !playerFeed.isLoadingMore) playerFeed.loadMore(Math.max(1, Math.ceil(count * 0.75)));
      if (systemFeed.canLoadMore && !systemFeed.isLoadingMore) systemFeed.loadMore(Math.max(1, Math.floor(count * 0.25)));
    },
  } : standardFeed;
  // Sekme görünür değilken canlı vitrin aboneliklerini kapat; odaktayken mevcut
  // sıralama davranışı değişmeden tüm akışlar birlikte güncellensin.
  const secondaryFeedEnabled = isFocused;
  const promotedFeed = usePromotedListingsState(secondaryFeedEnabled && !isSearchActive && sort === 'recommended');
  // A small category sample keeps one bulk-uploaded system model from filling
  // every visible system slot. The complete filtered feed remains paginated.
  const categoryFeed = useRecommendedListings(feedSeed, secondaryFeedEnabled && balancedFeed && !hasListingFilters(filters));
  const searchFeed = useGlobalSearchListings(deferredQuery, keepListingFeed, queryFilters(filters));
  const listings = useMemo(
    () => isSearchActive
      ? searchFeed.items
      : uniqueListings([
          ...(sort === 'recommended' ? promotedFeed.items : []),
          ...listingFeed.items,
          ...(balancedFeed && !hasListingFilters(filters) ? categoryFeed.items : []),
        ]),
    [balancedFeed, categoryFeed.items, filters, isSearchActive, listingFeed.items, promotedFeed.items, searchFeed.items, sort],
  );
  const filtersActive = hasListingFilters(filters);
  const draftFiltersActive = hasListingFilters(draft);
  const debouncedDraftFiltersActive = hasListingFilters(debouncedDraft);
  const filteredTotal = useFilteredListingsCount(queryFilters(filters), isFocused && !isSearchActive && filtersActive);
  // Taslak filtre sayacı yalnızca panel görünürken çalışır. Kapalı bir modal için
  // ikinci bir reaktif sorgu taşımak yoğun pazarda gereksiz yeniden çalışmalara yol açar.
  const draftFilteredTotal = useFilteredListingsCount(queryFilters(debouncedDraft), isFocused && filterOpen && !isSearchActive && debouncedDraftFiltersActive);
  // Marka/model kırılımı yalnız filtre paneli açıkken indirilir; kapalıyken
  // yoğun pazarda binlerce özet satırı boşuna okunmaz.
  const marketAggregationFeed = useMarketAggregations(isFocused && filterOpen);
  const marketAggregations = marketAggregationFeed.items;
  // Filtre sayıları ancak tüm özetler yüklendiğinde doğru olur. Panel açıkken
  // sonraki sayfaları da al; 200 satırda durmak sayıları kalıcı olarak gizliyordu.
  useEffect(() => {
    if (filterOpen && marketAggregationFeed.canLoadMore) {
      marketAggregationFeed.loadMore();
    }
  }, [filterOpen, marketAggregationFeed.canLoadMore, marketAggregations.length]);
  const facetCountsReady = !marketAggregationFeed.canLoadMore && !marketAggregationFeed.isLoadingMore;

  useEffect(() => {
    if (!filterOpen) return;
    const timer = setTimeout(() => setDebouncedDraft(draft), 350);
    return () => clearTimeout(timer);
  }, [draft, filterOpen]);

  useEffect(() => () => {
    if (priceFocusTimerRef.current) clearTimeout(priceFocusTimerRef.current);
    if (restoreRetryRef.current) clearTimeout(restoreRetryRef.current);
  }, []);

  // Öne çıkarma süresi dolduğunda sıralama yerelde tazelenir; sunucuya zaman
  // argümanı gönderilmez.
  const promotionNow = useMinuteNow();
  // Haftalık şampiyon bir kez okunur; her karta prop geçilir (kart başına ayrı
  // Convex aboneliği açılmaz).
  const championId = usePreviousGarageContestWinner(secondaryFeedEnabled)?.winnerPlayerId ?? null;
  const rankedResults = useMemo(
    () => isSearchActive
      ? listings
      : balancedFeed
        ? mixRecommendedListings(filterListings(listings, filters, deferredQuery), promotionNow, feedSeed, playerFeed.canLoadMore)
        : orderListingFeed(filterListings(listings, filters, deferredQuery), sort, promotionNow, feedSeed),
    [balancedFeed, deferredQuery, feedSeed, filters, isSearchActive, listings, playerFeed.canLoadMore, promotionNow, sort],
  );
  // Pagination must append to the displayed feed, not insert freshly ranked rows
  // above the reader. Filter/search/sort/refresh changes intentionally reset it.
  const feedScope = JSON.stringify([filters, deferredQuery, sort, feedSeed]);
  const filterFillRef = useRef({ scope: feedScope, pages: 0 });
  if (filterFillRef.current.scope !== feedScope) filterFillRef.current = { scope: feedScope, pages: 0 };
  const displayedFeedRef = useRef({ scope: feedScope, items: rankedResults });
  const sameFeedScope = displayedFeedRef.current.scope === feedScope;
  const waitingForFeed = !isFocused || (isSearchActive ? searchFeed.isLoading : listingFeed.isLoadingFirst);
  // At the top, a late promotion can take its proper position. After the
  // reader has scrolled, preserve visible rows and append new arrivals.
  const readerAtTop = scrollOffsetRef.current < 24 && !restorePendingRef.current;
  const results = sameFeedScope && waitingForFeed
    ? displayedFeedRef.current.items
    : sameFeedScope && !isSearchActive && sort === 'recommended'
      ? reconcileRecommendedListingFeed(displayedFeedRef.current.items, rankedResults, readerAtTop)
      : rankedResults;
  // Commit the displayed order without scheduling another render. Query hooks
  // may return fresh array references even when the listing values are unchanged.
  useLayoutEffect(() => {
    displayedFeedRef.current = { scope: feedScope, items: results };
  }, [feedScope, results]);
  resultsRef.current = results;

  // A bounded server scan can return a short or empty page even though more
  // filtered listings exist. Fill the first visible page without requiring a tap.
  // Stop after eight extra pages so very sparse filters cannot run indefinitely.
  useEffect(() => {
    if (!isFocused || isSearchActive || !filtersActive || isRefreshing || listingFeed.isLoadingFirst
      || !listingFeed.canLoadMore || results.length >= 12 || filteredTotal === 0
      || filterFillRef.current.pages >= 8) return;
    filterFillRef.current.pages += 1;
    listingFeed.loadMore(20);
  }, [feedScope, filteredTotal, filtersActive, isFocused, isRefreshing, isSearchActive,
    listingFeed.canLoadMore, listingFeed.isLoadingFirst, listingFeed.items.length, results.length]);

  useEffect(() => {
    if (!isSearchActive) useListingSession.getState().rememberLoadedItems(listingFeed.items.length);
  }, [isSearchActive, listingFeed.items.length]);

  const restoreSavedPosition = useCallback(() => {
    if (!listFocusedRef.current || !resultsRef.current.length) return;
    const snapshot = restoreSnapshotRef.current;
    const target = resolveListingScrollTarget(
      resultsRef.current.map((listing) => listing.id),
      snapshot,
    );
    if (target.kind === 'index') {
      listRef.current?.scrollToIndex({ index: target.index, animated: false, viewPosition: 0 });
    } else if (target.offset > 0) {
      listRef.current?.scrollToOffset({ offset: target.offset, animated: false });
    }
    scrollOffsetRef.current = snapshot.scrollOffset;
    anchorListingIdRef.current = snapshot.anchorListingId;
    anchorIndexRef.current = snapshot.anchorIndex;
    setShowScrollTop(shouldShowListingScrollTop(snapshot.scrollOffset));
    restorePendingRef.current = false;
  }, []);

  useFocusEffect(useCallback(() => {
    const { scrollOffset, anchorListingId, anchorIndex } = useListingSession.getState();
    restoreSnapshotRef.current = { scrollOffset, anchorListingId, anchorIndex };
    restoreRetryCountRef.current = 0;
    restorePendingRef.current = true;
    const frame = requestAnimationFrame(restoreSavedPosition);
    return () => {
      cancelAnimationFrame(frame);
      restorePendingRef.current = true;
      if (restoreRetryRef.current) {
        clearTimeout(restoreRetryRef.current);
        restoreRetryRef.current = null;
      }
    };
  }, [restoreSavedPosition]));

  useEffect(() => {
    if (!restorePendingRef.current || !results.length) return;
    const frame = requestAnimationFrame(restoreSavedPosition);
    return () => cancelAnimationFrame(frame);
  }, [restoreSavedPosition, results.length]);

  const resetListPosition = useCallback((resetPagination = false) => {
    scrollOffsetRef.current = 0;
    anchorListingIdRef.current = undefined;
    anchorIndexRef.current = undefined;
    restoreSnapshotRef.current = { scrollOffset: 0 };
    restorePendingRef.current = false;
    setShowScrollTop(false);
    const session = useListingSession.getState();
    if (resetPagination) session.resetResults();
    else session.resetScroll();
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    resetListPosition();
  }, [resetListPosition]);

  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!listFocusedRef.current || restorePendingRef.current) return;
    const scrollOffset = Math.max(0, event.nativeEvent.contentOffset.y);
    scrollOffsetRef.current = scrollOffset;
    setShowScrollTop((current) => {
      const next = shouldShowListingScrollTop(scrollOffset);
      return current === next ? current : next;
    });
    useListingSession.getState().rememberScroll(scrollOffset, anchorListingIdRef.current, anchorIndexRef.current);
  }, []);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken<Listing>[] }) => {
    if (!listFocusedRef.current || restorePendingRef.current) return;
    const firstVisible = viewableItems.find((entry) => entry.isViewable);
    if (!firstVisible?.item) return;
    anchorListingIdRef.current = firstVisible.item.id;
    anchorIndexRef.current = firstVisible.index ?? undefined;
    useListingSession.getState().rememberScroll(scrollOffsetRef.current, firstVisible.item.id, firstVisible.index ?? undefined);
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 20 }).current;
  const priceScope = useMemo(() => filterListings(listings, { ...draft, minPrice: '', maxPrice: '' }, deferredQuery), [deferredQuery, draft, listings]);
  const priceBounds = useMemo(() => priceScope.length ? { min: Math.min(...priceScope.map((item) => item.price)), max: Math.max(...priceScope.map((item) => item.price)) } : undefined, [priceScope]);
  const activeCategory = filters.category === 'all' ? { label: 'Tüm İlanlar' } : categoryMeta(filters.category);
  const activeCount = countFilters(filters);

  const refreshFeed = useCallback(() => {
    setIsRefreshing(true);
    setFeedSeed((current) => {
      const next = createListingFeedSeed();
      return next === current ? (current + 1) % 0x7fffffff : next;
    });
  }, []);

  useEffect(() => {
    if (!isRefreshing || (balancedFeed && listingFeed.isLoadingFirst)) return;
    const frame = requestAnimationFrame(() => {
      resetListPosition();
      setIsRefreshing(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [balancedFeed, isRefreshing, listingFeed.isLoadingFirst, resetListPosition]);

  const revealPriceInputs = useCallback(() => {
    if (priceFocusTimerRef.current) clearTimeout(priceFocusTimerRef.current);
    requestAnimationFrame(() => filterScrollRef.current?.scrollToEnd({ animated: true }));
    // iOS klavye açılma animasyonu tamamlandığında son konumu bir kez daha
    // hizala. Android'de pencere `resize` olduktan sonra aynı çağrı yeterlidir.
    priceFocusTimerRef.current = setTimeout(() => {
      filterScrollRef.current?.scrollToEnd({ animated: true });
      priceFocusTimerRef.current = null;
    }, 260);
  }, []);
  const closeFilters = () => { Keyboard.dismiss(); setFilterOpen(false); };
  const openFilters = () => { setDraft(filters); setDraftSort(sort); setDebouncedDraft(filters); setFilterOpen(true); };
  const applyFilters = () => { Keyboard.dismiss(); setFilters(draft); setSort(isSearchActive ? 'recommended' : draftSort); setFilterOpen(false); resetListPosition(true); };
  const clearFilters = () => { setDraft(emptyListingFilters()); setDraftSort('recommended'); };
  const scrollToTop = useCallback(() => {
    restorePendingRef.current = false;
    scrollOffsetRef.current = 0;
    anchorListingIdRef.current = undefined;
    anchorIndexRef.current = undefined;
    restoreSnapshotRef.current = { scrollOffset: 0 };
    useListingSession.getState().resetScroll();
    setShowScrollTop(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const handleScrollToIndexFailed = useCallback(({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
    listRef.current?.scrollToOffset({ offset: Math.max(0, index * averageItemLength), animated: false });
    if (restoreRetryCountRef.current >= 2) return;
    restoreRetryCountRef.current += 1;
    if (restoreRetryRef.current) clearTimeout(restoreRetryRef.current);
    restoreRetryRef.current = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
      restoreRetryRef.current = null;
    }, 80);
  }, []);

  // İlk 12 normal ilan hazır olur olmaz ekran açılır. Küçük promosyon/öneri
  // havuzları arkadan birleşir; onların ağ gecikmesi ana ekranı bloke etmez.
  const isLoadingFirst = !isRefreshing && !isSearchActive && listingFeed.isLoadingFirst;
  const resultCountLabel = isSearchActive
    ? searchFeed.isPartial
      ? `İlk 100 arama sonucunda ${formatResultCount(results.length, 0)} ilan`
      : searchFeed.hasMore
        ? results.length === 0 ? 'Diğer arama sayfalarında ilan olabilir' : `Şu ana kadar ${formatResultCount(results.length, 0)} ilan yüklendi`
        : `${formatResultCount(results.length, 0)} ilan bulundu`
    : filtersActive
      ? filteredTotal === null
        ? listingFeed.status === 'Exhausted'
          ? `${formatResultCount(results.length, 0)} ilan bulundu`
          : `Şu ana kadar ${formatResultCount(results.length, 0)} ilan yüklendi`
        : filteredTotal === undefined ? 'İlanlar sayılıyor…' : `${formatResultCount(filteredTotal, 0)} ilan bulundu`
      : totalActive === undefined ? 'İlanlar sayılıyor…' : `Piyasada toplam ${formatResultCount(totalActive, 0)} aktif ilan`;

  return <View style={styles.screen}>
    <MarketHeader title="İlanlar" compact />
    <Pressable accessibilityRole="button" accessibilityLabel="Araç aranıyor ilanlarını gör" onPress={() => router.push('/wanted' as any)} style={{ backgroundColor: '#EAF4F9', paddingVertical: 10, alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.brandBlue, fontWeight: '900' }}>ARAÇ ARANIYOR · Alıcı ilanlarını gör →</Text></Pressable>
    <GuideTarget id="listings.filter" style={styles.searchBar}><View style={styles.search}><AppIcon name="search" size={17} color={colors.muted} /><TextInput accessibilityLabel="İlanlarda akıllı arama" value={query} onChangeText={handleQueryChange} maxLength={120} style={styles.input} placeholder="Marka, model, paket, şehir veya ilan no" placeholderTextColor={colors.subtle} returnKeyType="search" /></View><Pressable accessibilityLabel="Sol filtre panelini aç" onPress={openFilters} style={styles.filterButton}><AppIcon name="filter" size={16} color={colors.surface} /><Text style={styles.filterButtonText}>FİLTRE</Text>{activeCount ? <View style={styles.filterBadge}><Text style={styles.filterBadgeText}>{activeCount}</Text></View> : null}</Pressable></GuideTarget>

    {activeCount ? <ScrollView horizontal style={styles.activeScroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeFilters}><Text style={styles.activeLabel}>AKTİF FİLTRELER</Text>{filterSummaries(filters).map((item) => <View key={item} style={styles.activeChip}><Text style={styles.activeChipText}>{item}</Text></View>)}<Pressable accessibilityLabel="Tüm filtreleri kaldır" onPress={() => { const cleared = emptyListingFilters(); setFilters(cleared); setDraft(cleared); setSort('recommended'); setDraftSort('recommended'); resetListPosition(true); }}><Text style={styles.clearInline}>Temizle</Text></Pressable></ScrollView> : null}

    <View style={styles.resultRow}><View><Text style={styles.resultTitle}>{activeCategory.label}</Text><Text style={styles.result}>{resultCountLabel}</Text></View><Text style={styles.updated}>Canlı piyasa</Text></View>
    <View style={styles.columnHeader}><Text style={styles.columnListing}>İLAN BİLGİLERİ</Text><Text style={styles.columnPrice}>FİYAT / TARİH</Text></View>
    <GuideTarget id="listings.results" style={styles.resultsGuide}><FlatList
      ref={listRef}
      data={results}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <ListingCard listing={item} horizontal now={promotionNow} championId={championId} onPress={() => { useListingSession.getState().rememberScroll(scrollOffsetRef.current, anchorListingIdRef.current, anchorIndexRef.current); router.push(`/listing/${item.id}`); }} />}
      contentContainerStyle={styles.list}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      showsVerticalScrollIndicator={false}
      onScroll={handleListScroll}
      scrollEventThrottle={100}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={viewabilityConfig}
      onScrollToIndexFailed={handleScrollToIndexFailed}
      refreshing={isRefreshing}
      onRefresh={refreshFeed}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (isSearchActive && searchFeed.canLoadMore && !searchFeed.isLoadingMore) searchFeed.loadMore();
        if (!isSearchActive && results.length > 0 && (!filtersActive || results.length >= 12) && listingFeed.canLoadMore && !listingFeed.isLoadingMore) listingFeed.loadMore(20);
      }}
      ListFooterComponent={isSearchActive
        ? searchFeed.isLoadingMore ? <View style={styles.footerLoad}><ActivityIndicator color={colors.brandBlue} /></View>
          : searchFeed.canLoadMore ? <Pressable accessibilityLabel="Daha fazla arama sonucu yükle" onPress={searchFeed.loadMore} style={styles.loadMore}><Text style={styles.loadMoreText}>Daha fazla ilan ▾</Text></Pressable> : null
        : listingFeed.isLoadingMore ? <View style={styles.footerLoad}><ActivityIndicator color={colors.brandBlue} /></View>
          : listingFeed.canLoadMore ? <Pressable accessibilityLabel="Sonraki sayfa" onPress={() => listingFeed.loadMore(20)} style={styles.loadMore}><Text style={styles.loadMoreText}>Sonraki sayfa ▾</Text></Pressable> : null}
      ListEmptyComponent={isLoadingFirst || (isSearchActive && searchFeed.isLoading) ? <ListingSkeleton /> : <View style={styles.empty}><Text style={styles.emptyTitle}>{isSearchActive && searchFeed.isPartial ? 'İlk 100 arama sonucunda ilan bulunamadı.' : (isSearchActive ? searchFeed.hasMore : listingFeed.canLoadMore || listingFeed.isLoadingMore) ? 'İlanlar yükleniyor…' : 'Bu ölçütlerde ilan bulunamadı.'}</Text><Text style={styles.emptyText}>{(isSearchActive ? searchFeed.hasMore : listingFeed.canLoadMore || listingFeed.isLoadingMore) ? 'Eşleşen ilanlar sonraki sayfalarda olabilir.' : 'Filtreleri değiştirerek yeniden arayın.'}</Text>{(isSearchActive ? searchFeed.canLoadMore : listingFeed.canLoadMore) ? <Pressable accessibilityRole="button" accessibilityLabel="Sonraki ilanları yükle" onPress={() => isSearchActive ? searchFeed.loadMore() : listingFeed.loadMore(20)} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Sonraki ilanları yükle</Text></Pressable> : null}<Pressable accessibilityLabel="Filtreleri yeniden aç" onPress={openFilters} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Filtreleri Değiştir</Text></Pressable></View>}
    /></GuideTarget>

    {showScrollTop ? <Pressable accessibilityRole="button" accessibilityLabel="İlan listesinin en üstüne çık" onPress={scrollToTop} style={({ pressed }) => [styles.scrollTopButton, pressed && styles.scrollTopPressed]}><AppIcon name="up" size={20} color={colors.surface} /><Text style={styles.scrollTopText}>EN ÜSTE ÇIK</Text></Pressable> : null}

    <Modal visible={filterOpen} transparent animationType="fade" onRequestClose={closeFilters}>
      <View style={styles.modalRow}><ModalDrawerFrame keyboard style={styles.drawer}><View style={[styles.drawerHeader, { paddingTop: spacing.sm, paddingBottom: spacing.sm }]}><Pressable accessibilityLabel="Filtre panelini kapat" onPress={closeFilters} style={styles.closeButton}><AppIcon name="back" size={19} color={colors.surface} /></Pressable><View><Text style={styles.drawerTitle}>Detaylı Arama</Text><Text style={styles.drawerSubtitle}>Sıralama ve ilan filtreleri</Text></View></View>
        <ScrollView ref={filterScrollRef} contentContainerStyle={styles.drawerContent} keyboardDismissMode={keyboardLayout.dismissMode} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <AccordionSection id="sort" title="Sıralama" summary={isSearchActive ? 'Alaka düzeyi' : sortLabel(draftSort)} open={openSections.includes('sort')} onToggle={() => setOpenSections(toggleSection(openSections, 'sort'))}><SingleOptionList options={isSearchActive ? [{ value: 'recommended', label: 'Alaka düzeyi' }] : visibleSortOptions} value={isSearchActive ? 'recommended' : draftSort} onChange={setDraftSort} />{isSearchActive ? <Text style={styles.locationHint}>Fiyat veya tarihe göre sıralamak için arama metnini temizleyin.</Text> : null}</AccordionSection>
          <AccordionSection id="category" title="Kategori" summary={draft.category === 'all' ? 'Tüm Kategoriler' : categoryMeta(draft.category).label} open={openSections.includes('category')} onToggle={() => setOpenSections(toggleSection(openSections, 'category'))}><MultiOptionList options={categoriesFor(marketAggregations).map((cat) => ({ value: cat, label: categoryMeta(cat as VehicleCategory).label, count: isSearchActive || !facetCountsReady ? undefined : summaryCount(marketAggregations, cat) }))} values={draft.category === 'all' ? [] : [draft.category]} onToggle={(cat) => { const nextCat = (draft.category === cat ? 'all' : cat) as ListingFilters['category']; setDraft({ ...draft, category: nextCat, brands: draft.brands.filter((b) => brandsFor(marketAggregations, nextCat).includes(b)), models: [] }); setOpenSections(nextCat === 'all' ? ['category'] : ['brand']); }} /></AccordionSection>
          <AccordionSection id="brand" title="Marka" summary={draft.brands.length ? `${draft.brands.length} marka seçildi` : 'Tüm Markalar'} open={openSections.includes('brand')} onToggle={() => setOpenSections(toggleSection(openSections, 'brand'))}><MultiOptionList options={brandsFor(marketAggregations, draft.category).map((brand) => ({ value: brand, label: brand, count: isSearchActive || !facetCountsReady ? undefined : summaryCount(marketAggregations.filter((a) => a.brand === brand), draft.category) }))} values={draft.brands} onToggle={(brand) => setDraft({ ...draft, brands: toggleValue(draft.brands, brand), models: draft.models.filter((model) => modelsForBrands(marketAggregations, toggleValue(draft.brands, brand), draft.category).includes(model)) })} /></AccordionSection>
          <AccordionSection id="model" title="Model" summary={draft.models.length ? `${draft.models.length} model seçildi` : 'Tüm Modeller'} open={openSections.includes('model')} onToggle={() => setOpenSections(toggleSection(openSections, 'model'))}><MultiOptionList options={modelsForBrands(marketAggregations, draft.brands, draft.category).map((model) => ({ value: model, label: model, count: isSearchActive || !facetCountsReady ? undefined : summaryCount(marketAggregations.filter((a) => (!draft.brands.length || draft.brands.includes(a.brand)) && a.model === model), draft.category) }))} values={draft.models} onToggle={(model) => setDraft({ ...draft, models: toggleValue(draft.models, model) })} emptyText="Model görmek için en az bir marka seçin." /></AccordionSection>
          {marketAggregationFeed.canLoadMore ? <Pressable accessibilityRole="button" accessibilityLabel="Daha fazla marka ve model yükle" onPress={marketAggregationFeed.loadMore} style={styles.optionRow}><Text style={styles.optionLabel}>Daha fazla marka ve model yükle</Text></Pressable> : null}
          {marketAggregationFeed.isLoadingMore ? <Text style={styles.locationHint}>Marka ve modeller yükleniyor…</Text> : null}
          <AccordionSection id="location" title="İl / İlçe" summary={draft.locationQuery.trim() || 'Tüm Türkiye'} open={openSections.includes('location')} onToggle={() => setOpenSections(toggleSection(openSections, 'location'))}><Text style={styles.locationHint}>Önce ili, ardından ilçeyi seçin. İl geneli için “Tüm il” seçeneğini kullanabilirsiniz.</Text><LocationFilterPicker value={draft.locationQuery} onChange={(locationQuery) => setDraft({ ...draft, locationQuery })} /></AccordionSection>
          <AccordionSection id="price" title="Fiyat" summary={rangeSummary(draft.minPrice, draft.maxPrice, '₺')} open={openSections.includes('price')} onToggle={() => setOpenSections(toggleSection(openSections, 'price'))}><Text style={styles.marketRange}>{priceBounds ? `${isSearchActive ? 'Yüklenen ilanlarda' : 'Seçiminizde'}: ${formatNumeric(priceBounds.min)} ₺ – ${formatNumeric(priceBounds.max)} ₺` : isSearchActive && searchFeed.hasMore ? 'Fiyat aralığı için diğer arama sayfalarını da inceleyin.' : 'Bu seçimde ilan bulunmuyor.'}</Text><View style={styles.rangeRow}><DrawerInput label="En düşük fiyat" placeholder={priceBounds ? formatNumeric(priceBounds.min) : 'En düşük ₺'} value={draft.minPrice} onChangeText={(minPrice) => setDraft({ ...draft, minPrice })} onFocus={revealPriceInputs} numeric /><DrawerInput label="En yüksek fiyat" placeholder={priceBounds ? formatNumeric(priceBounds.max) : 'En yüksek ₺'} value={draft.maxPrice} onChangeText={(maxPrice) => setDraft({ ...draft, maxPrice })} onFocus={revealPriceInputs} numeric /></View></AccordionSection>
        </ScrollView>
        <View style={[styles.drawerFooter, { paddingBottom: spacing.md }]}><Pressable accessibilityLabel="Filtreleri temizle" onPress={clearFilters} style={styles.resetButton}><Text style={styles.resetText}>Temizle</Text></Pressable><Pressable accessibilityLabel="Filtreleri uygula ve ilanları göster" onPress={applyFilters} style={styles.showButton}><Text style={styles.showText}>{isSearchActive ? 'İlanları Göster' : draftFiltersActive ? (draftFilteredTotal === null ? 'İlanları Göster' : draftFilteredTotal === undefined ? 'İlanlar sayılıyor…' : `${formatResultCount(draftFilteredTotal, 0)} İlanı Göster`) : totalActive === undefined ? 'İlanlar sayılıyor…' : `${formatResultCount(totalActive, 0)} İlanı Göster`}</Text></Pressable></View>
      </ModalDrawerFrame><Pressable accessibilityLabel="Filtre paneli dışını kapat" onPress={closeFilters} style={styles.scrim} /></View>
    </Modal>
  </View>;
}

function ListingSkeleton() {
  return <View accessibilityLabel="İlanlar yükleniyor" accessibilityRole="progressbar">
    {[0, 1, 2, 3].map((row) => <View key={row} style={{ flexDirection: 'row', padding: 14, gap: 14, borderBottomWidth: 1, borderColor: colors.border }}>
      <View style={{ width: 100, height: 76, borderRadius: 6, backgroundColor: colors.border }} />
      <View style={{ flex: 1, gap: 12, paddingTop: 6 }}><View style={{ height: 12, width: '85%', backgroundColor: colors.border }} /><View style={{ height: 10, width: '55%', backgroundColor: colors.border }} /></View>
    </View>)}
  </View>;
}

function filterListings(listings: Listing[], filters: ListingFilters, query: string) {
  const locationQuery = filters.locationQuery.trim().toLocaleLowerCase(runtimeLocaleTag());
  const minPrice = Number(filters.minPrice) || 0;
  const maxPrice = Number(filters.maxPrice) || Infinity;
  return listings
    .filter((item) => categoryMatches(item, filters.category))
    .filter((item) => !filters.brands.length || filters.brands.includes(item.brand))
    .filter((item) => !filters.models.length || filters.models.includes(item.model))
    .filter((item) => !locationQuery || item.location.toLocaleLowerCase(runtimeLocaleTag()).includes(locationQuery))
    .filter((item) => item.price >= minPrice && item.price <= maxPrice)
    .filter((item) => matchesSmartSearch([
      item.title, item.brand, item.model, item.trim, item.year, item.fuel,
      item.transmission, item.color, item.bodyType, item.location, item.vehicleId,
      item.seller, item.galleryName,
    ], query));
}
function uniqueListings(listings: Listing[]) { return [...new Map(listings.map((listing) => [listing.id, listing])).values()]; }
function hasListingFilters(filters: ListingFilters) { return filters.category !== 'all' || countFilters(filters) > 0; }
function formatResultCount(count: number | null | undefined, fallback: number) { return (count ?? fallback).toLocaleString('tr-TR'); }
function categoryMatches(item: Listing, category: ListingFilters['category']) { return category === 'all' || (item.category ?? 'automobile') === category; }
function catMatch(a: any, category: ListingFilters['category']) { return category === 'all' || (a.categoryCountsReady ? (a.categoryCounts?.[category] ?? 0) > 0 : (a.category ?? 'automobile') === category); }
function summaryCount(aggs: any[], category: string): number | undefined {
  if (category !== 'all' && aggs.some(a => !a.categoryCountsReady)) return undefined;
  return aggs.reduce((sum, a) => sum + (category === 'all' ? a.count : (a.categoryCounts?.[category] ?? 0)), 0);
}
function categoriesFor(aggs: any[]) {
  return [...new Set([
    ...aggs.flatMap((a) => a.categoryCountsReady ? Object.keys(a.categoryCounts ?? {}) : [a.category ?? 'automobile']),
    ...vehicleCatalog.flatMap((brand) => brand.models.map((model) => model.category)),
  ])];
}
function brandsFor(aggs: any[], category: ListingFilters['category'] = 'all') {
  return [...new Set([
    ...aggs.filter((a) => catMatch(a, category)).map((a) => a.brand),
    ...vehicleCatalog.filter((brand) => brand.models.some((model) => category === 'all' || model.category === category)).map((brand) => brand.name),
  ])].sort((a, b) => a.localeCompare(b, 'tr'));
}
function modelsForBrands(aggs: any[], brands: string[], category: ListingFilters['category'] = 'all') {
  if (!brands.length) return [];
  return [...new Set([
    ...aggs.filter((a) => catMatch(a, category) && brands.includes(a.brand)).map((a) => a.model),
    ...vehicleCatalog.filter((brand) => brands.includes(brand.name)).flatMap((brand) =>
      brand.models.filter((model) => category === 'all' || model.category === category).map((model) => model.name)),
  ])].sort((a, b) => a.localeCompare(b, 'tr'));
}
function countFilters(filters: ListingFilters) { return filters.brands.length + filters.models.length + (filters.locationQuery.trim() ? 1 : 0) + (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0); }
function filterSummaries(filters: ListingFilters) { const values: string[] = [...filters.brands, ...filters.models]; if (filters.locationQuery.trim()) values.push(filters.locationQuery.trim()); if (filters.minPrice) values.push(`Min ${filters.minPrice} ₺`); if (filters.maxPrice) values.push(`Max ${filters.maxPrice} ₺`); return values; }
function formatNumeric(value: number) { return new Intl.NumberFormat(runtimeLocaleTag()).format(value); }
function toggleSection(sections: AccordionKey[], id: AccordionKey) { return sections.includes(id) ? sections.filter((item) => item !== id) : [...sections, id]; }
function toggleValue(values: string[], value: string) { return values.includes(value) ? values.filter((item) => item !== value) : [...values, value]; }
function rangeSummary(min: string, max: string, suffix = '') { if (!min && !max) return 'Tümü'; return `${min || '…'} – ${max || '…'} ${suffix}`.trim(); }

function AccordionSection({ title, summary, open, onToggle, children }: { id: AccordionKey; title: string; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode }) { return <View style={styles.accordion}><Pressable accessibilityLabel={`${title} filtresini ${open ? 'kapat' : 'aç'}`} onPress={onToggle} style={styles.accordionHeader}><View style={styles.accordionCopy}><Text style={styles.filterSectionTitle}>{title.toLocaleUpperCase(runtimeLocaleTag())}</Text><Text style={styles.accordionSummary} numberOfLines={1}>{summary}</Text></View><AppIcon name={open ? 'down' : 'right'} size={15} color={colors.brandBlue} /></Pressable>{open ? <View style={styles.accordionBody}>{children}</View> : null}</View>; }
function SingleOptionList<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) { return <View style={styles.optionList}>{options.map((option) => { const selected = option.value === value; return <Pressable accessibilityLabel={`${option.label} sıralamasını seç`} accessibilityRole="radio" accessibilityState={{ selected }} key={option.value} onPress={() => onChange(option.value)} style={styles.optionRow}><View style={styles.radio}>{selected ? <View style={styles.radioDot} /> : null}</View><Text style={styles.optionLabel}>{option.label}</Text></Pressable>; })}</View>; }
function MultiOptionList({ options, values, onToggle, emptyText }: { options: { value: string; label: string; count?: number }[]; values: string[]; onToggle: (value: string) => void; emptyText?: string }) { if (!options.length) return <Text style={styles.optionEmpty}>{emptyText ?? 'Seçenek bulunamadı.'}</Text>; return <View style={styles.optionList}>{options.map((option) => { const selected = values.includes(option.value); return <Pressable accessibilityLabel={`${option.label} çoklu filtre seçeneği`} key={option.value} onPress={() => onToggle(option.value)} style={styles.optionRow}><View style={[styles.checkbox, selected && styles.checkboxSelected]}>{selected ? <Text style={styles.checkmark}>✓</Text> : null}</View><Text style={styles.optionLabel}>{option.label}</Text>{option.count !== undefined ? <Text style={styles.optionCount}>{option.count}</Text> : null}</Pressable>; })}</View>; }
function LocationFilterPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [query, setQuery] = useState('');
  const [changingProvince, setChangingProvince] = useState(false);
  const [rawProvince, rawDistrict] = value.split(',').map((part) => part.trim());
  const province = provinces.includes(rawProvince) ? rawProvince : '';
  const district = province && districtsFor(province).includes(rawDistrict) ? rawDistrict : '';
  const choosingProvince = !province || changingProvince;
  const source = choosingProvince ? provinces : districtsFor(province);
  const options = source.filter((item) => normalizeSearchText(item).includes(normalizeSearchText(query)));
  const choose = (item: string) => {
    if (choosingProvince) {
      onChange(formatLocation(item));
      setChangingProvince(false);
    } else {
      onChange(formatLocation(province, item));
    }
    setQuery('');
  };
  return <View>
    {province ? <View style={styles.locationSelected}><View style={styles.locationSelectedCopy}><Text style={styles.locationSelectedLabel}>SEÇİLEN KONUM</Text><Text style={styles.locationSelectedValue}>{formatLocation(province, district || undefined)}</Text></View><Pressable accessibilityLabel="Seçilen ili değiştir" onPress={() => { setChangingProvince(true); setQuery(''); }} style={styles.locationChange}><Text style={styles.locationChangeText}>İLİ DEĞİŞTİR</Text></Pressable></View> : null}
    {!choosingProvince && province ? <Pressable accessibilityLabel={`${province} il genelini seç`} onPress={() => onChange(formatLocation(province))} style={[styles.locationOption, !district && styles.locationOptionSelected]}><Text style={[styles.locationOptionText, !district && styles.locationOptionTextSelected]}>Tüm {province}</Text>{!district ? <Text style={styles.locationCheck}>✓</Text> : null}</Pressable> : null}
    <DrawerInput label={choosingProvince ? 'İl ara' : 'İlçe ara'} placeholder={choosingProvince ? 'İl adını yaz' : `${province} ilçesi ara`} value={query} onChangeText={setQuery} />
    <View style={styles.locationOptions}>{options.map((item) => { const selected = choosingProvince ? item === province : item === district; return <Pressable accessibilityLabel={`${item} ${choosingProvince ? 'ilini' : 'ilçesini'} seç`} key={item} onPress={() => choose(item)} style={[styles.locationOption, selected && styles.locationOptionSelected]}><Text style={[styles.locationOptionText, selected && styles.locationOptionTextSelected]}>{item}</Text>{selected ? <Text style={styles.locationCheck}>✓</Text> : <AppIcon name="right" size={14} color={colors.subtle} />}</Pressable>; })}</View>
    {value ? <Pressable accessibilityLabel="Konum filtresini temizle" onPress={() => { onChange(''); setChangingProvince(false); setQuery(''); }} style={styles.locationClear}><Text style={styles.locationClearText}>Konumu temizle</Text></Pressable> : null}
  </View>;
}
function DrawerInput({ label, placeholder = label, value, onChangeText, onFocus, numeric = false }: { label: string; placeholder?: string; value: string; onChangeText: (value: string) => void; onFocus?: () => void; numeric?: boolean }) { return <TextInput accessibilityLabel={label} value={value} onChangeText={(text) => onChangeText(numeric ? text.replace(/[^0-9]/g, '') : text)} onFocus={onFocus} placeholder={placeholder} placeholderTextColor={colors.subtle} keyboardType={numeric ? 'number-pad' : 'default'} style={styles.drawerInput} />; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  resultsGuide: { flex: 1 },
  scrollTopButton: { position: 'absolute', right: spacing.lg, bottom: spacing.lg, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: spacing.md, borderRadius: 23, backgroundColor: colors.brandBlue, boxShadow: '0 3px 10px rgba(0,0,0,0.24)' },
  scrollTopPressed: { opacity: 0.78 },
  scrollTopText: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  marketTabs: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  marketTab: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  marketTabActive: { borderBottomColor: colors.brandBlue },
  marketTabText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  marketTabTextActive: { color: colors.brandBlue, fontWeight: '900' },
  searchBar: { flexDirection: 'row', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, search: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: '#FAFAFA' }, input: { flex: 1, paddingHorizontal: spacing.sm, color: colors.text, fontSize: 11 }, filterButton: { width: 74, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.brandBlue }, filterButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900' }, filterBadge: { position: 'absolute', right: 4, top: 3, minWidth: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }, filterBadgeText: { color: colors.ink, fontSize: 7, fontWeight: '900' },
  breadcrumb: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: '#F0F0F0' }, breadcrumbText: { color: colors.brandBlue, fontSize: 8, fontWeight: '700' }, activeScroller: { flexGrow: 0, backgroundColor: colors.surface }, activeFilters: { minHeight: 45, alignItems: 'center', gap: 5, paddingHorizontal: spacing.lg }, activeLabel: { color: colors.muted, fontSize: 6, fontWeight: '900', marginRight: 3 }, activeChip: { paddingHorizontal: 7, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, activeChipText: { color: colors.ink, fontSize: 7, fontWeight: '800' }, clearInline: { color: colors.danger, fontSize: 7, fontWeight: '800', marginLeft: 5 },
  toolbar: { height: 47, flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, tool: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRightWidth: 1, borderRightColor: colors.border }, toolText: { color: colors.text, fontSize: 8, fontWeight: '700' }, resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: spacing.lg, paddingVertical: spacing.md }, resultTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, result: { color: colors.muted, fontSize: 8, marginTop: 3 }, updated: { color: colors.subtle, fontSize: 6 }, columnHeader: { height: 30, flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.lg, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, columnListing: { flex: 1, color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 }, columnPrice: { color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 }, list: { marginHorizontal: spacing.lg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border, paddingBottom: 100 }, separator: { height: 1, backgroundColor: colors.border }, footerLoad: { paddingVertical: spacing.lg, alignItems: 'center' }, loadMore: { margin: spacing.md, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, loadMoreText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, empty: { alignItems: 'center', padding: spacing.xxxl, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, emptyText: { color: colors.muted, fontSize: 8, marginTop: spacing.sm }, emptyButton: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.lg, backgroundColor: colors.brandBlue }, emptyButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  modalRow: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.5)' }, drawer: { width: '88%', height: '100%', backgroundColor: colors.background }, scrim: { flex: 1 }, drawerHeader: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: '#2D2D2D' }, closeButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm }, drawerTitle: { color: colors.surface, fontSize: 15, fontWeight: '900' }, drawerSubtitle: { color: '#BDBDBD', fontSize: 7, marginTop: 2 }, drawerContent: { paddingBottom: spacing.xl }, accordion: { marginTop: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, accordionHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg }, accordionCopy: { flex: 1 }, filterSectionTitle: { color: colors.ink, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, accordionSummary: { color: colors.muted, fontSize: 8, marginTop: 4 }, accordionBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, borderTopWidth: 1, borderTopColor: '#EEEEEE' }, subFilterTitle: { color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 4 }, locationHint: { color: colors.muted, fontSize: 8, lineHeight: 13, marginTop: spacing.md, marginBottom: spacing.sm }, locationClear: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', marginTop: spacing.sm }, locationClearText: { color: colors.brandBlue, fontSize: 9, fontWeight: '800' }, marketRange: { color: colors.brandBlue, fontSize: 8, fontWeight: '800', marginTop: spacing.md, padding: spacing.sm, backgroundColor: '#F2F7F9' }, optionList: { borderTopWidth: 1, borderTopColor: colors.border }, optionRow: { minHeight: 39, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EEEEEE' }, radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandBlue }, checkbox: { width: 17, height: 17, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' }, checkboxSelected: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, checkmark: { color: colors.surface, fontSize: 10, fontWeight: '900' }, optionLabel: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '700', marginLeft: spacing.sm }, optionCount: { color: colors.subtle, fontSize: 8 }, optionEmpty: { color: colors.muted, fontSize: 8, paddingVertical: spacing.lg, textAlign: 'center' }, rangeRow: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.md }, drawerInput: { flex: 1, height: 42, marginTop: spacing.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA', color: colors.text, fontSize: 9 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: spacing.md }, chip: { minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA' }, chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' }, chipText: { color: colors.muted, fontSize: 8, fontWeight: '700' }, chipTextActive: { color: colors.brandBlue, fontWeight: '900' }, drawerFooter: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, resetButton: { width: 78, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.ink }, resetText: { color: colors.ink, fontSize: 9, fontWeight: '800' }, showButton: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, showText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  locationSelected: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9' },
  locationSelectedCopy: { flex: 1, minWidth: 0 },
  locationSelectedLabel: { color: colors.muted, fontSize: 7, fontWeight: '900' },
  locationSelectedValue: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', marginTop: 3 },
  locationChange: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm },
  locationChangeText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  locationOptions: { marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  locationOption: { minHeight: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  locationOptionSelected: { backgroundColor: '#EEF5F8' },
  locationOptionText: { flex: 1, color: colors.text, fontSize: 10, fontWeight: '700' },
  locationOptionTextSelected: { color: colors.brandBlue, fontWeight: '900' },
  locationCheck: { color: colors.brandBlue, fontSize: 12, fontWeight: '900' },
});
