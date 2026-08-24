import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { ListingCard } from '@/components/ui/ListingCard';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { categoryMeta } from '@/data/categories';
import { usePaginatedListings, useActiveListingsCount, useMarketAggregations, useGlobalSearchListings } from '@/hooks/useMarketData';
import { Listing } from '@/types/market';
import { VehicleCategory } from '@/types/vehicle';
import { GuideTarget } from '@/components/tutorial/GuideTargets';
import { isListingPromoted } from '@/lib/promotion';
import { useMinuteNow } from '@/hooks/useClockRefresh';

type SortMode = 'recommended' | 'newest' | 'priceLow';
// Filtre yalnızca Marka + Model + Fiyat. (category yalnızca navigasyondan gelir,
// ör. ana ekrandan kategori seçimi; filtre panelinde gösterilmez.)
type Filters = {
  category: VehicleCategory | 'all';
  brands: string[];
  models: string[];
  minPrice: string;
  maxPrice: string;
};

type AccordionKey = 'category' | 'brand' | 'model' | 'price';
const emptyFilters = (): Filters => ({ category: 'all', brands: [], models: [], minPrice: '', maxPrice: '' });

export default function ListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ category?: string; q?: string; brand?: string }>();
  const totalActive = useActiveListingsCount();
  const initialFilters = { ...emptyFilters(), category: (params.category as VehicleCategory) || 'all', brands: params.brand ? [params.brand] : [] };
  const [query, setQuery] = useState(params.q ?? '');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [draft, setDraft] = useState<Filters>(initialFilters);

  const listingFeed = usePaginatedListings({
    category: filters.category === 'all' ? undefined : filters.category,
    brands: filters.brands.length > 0 ? filters.brands : undefined,
    models: filters.models.length > 0 ? filters.models : undefined,
    minPrice: filters.minPrice ? parseInt(filters.minPrice, 10) : undefined,
    maxPrice: filters.maxPrice ? parseInt(filters.maxPrice, 10) : undefined,
  }, 20);
  const searchFeed = useGlobalSearchListings(query);
  const isSearchActive = query.trim().length > 0;
  const listings = isSearchActive ? searchFeed.items : listingFeed.items;
  const marketAggregations = useMarketAggregations();

  const [filterOpen, setFilterOpen] = useState(false);
  const sort: SortMode = 'recommended';
  const [openSections, setOpenSections] = useState<AccordionKey[]>(['category']);

  useEffect(() => {
    const next = { ...emptyFilters(), category: (params.category as VehicleCategory) || 'all', brands: params.brand ? [params.brand] : [] };
    setFilters(next); setDraft(next); setQuery(params.q ?? '');
  }, [params.brand, params.category, params.q]);

  // Öne çıkarma süresi dolduğunda sıralama yerelde tazelenir; sunucuya zaman
  // argümanı gönderilmez.
  const promotionNow = useMinuteNow();
  const results = useMemo(() => sortListings(filterListings(listings, filters, query), sort, promotionNow), [filters, listings, promotionNow, query, sort]);
  const draftResults = useMemo(() => filterListings(listings, draft, query), [draft, listings, query]);
  const priceScope = useMemo(() => filterListings(listings, { ...draft, minPrice: '', maxPrice: '' }, query), [draft, listings, query]);
  const priceBounds = useMemo(() => priceScope.length ? { min: Math.min(...priceScope.map((item) => item.price)), max: Math.max(...priceScope.map((item) => item.price)) } : undefined, [priceScope]);
  const activeCategory = filters.category === 'all' ? { label: 'Tüm İlanlar' } : categoryMeta(filters.category);
  const activeCount = countFilters(filters);

  const openFilters = () => { setDraft(filters); setFilterOpen(true); };
  const applyFilters = () => { setFilters(draft); setFilterOpen(false); };
  const clearFilters = () => { const cleared = { ...emptyFilters(), category: draft.category }; setDraft(cleared); };

  const isLoadingFirst = isSearchActive ? searchFeed.isLoading : listingFeed.isLoadingFirst;
  if (isLoadingFirst) return <View style={styles.screen}><MarketHeader title="İlanlar" compact /><ScreenState kind="loading" title="İlanlar yükleniyor" description="Piyasa verileri hazırlanıyor." /></View>;

  return <View style={styles.screen}>
    <MarketHeader title="İlanlar" compact />
    <View style={styles.searchBar}><GuideTarget id="listings.search" style={styles.search}><AppIcon name="search" size={17} color={colors.muted} /><TextInput accessibilityLabel="İlanlarda ara" value={query} onChangeText={setQuery} style={styles.input} placeholder="Kelime, ilan no veya satıcı ara" placeholderTextColor={colors.subtle} /></GuideTarget><GuideTarget id="listings.filter"><Pressable accessibilityLabel="Sol filtre panelini aç" onPress={openFilters} style={styles.filterButton}><AppIcon name="filter" size={16} color={colors.surface} /><Text style={styles.filterButtonText}>FİLTRE</Text>{activeCount ? <View style={styles.filterBadge}><Text style={styles.filterBadgeText}>{activeCount}</Text></View> : null}</Pressable></GuideTarget></View>

    {activeCount ? <ScrollView horizontal style={styles.activeScroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeFilters}><Text style={styles.activeLabel}>AKTİF FİLTRELER</Text>{filterSummaries(filters).map((item) => <View key={item} style={styles.activeChip}><Text style={styles.activeChipText}>{item}</Text></View>)}<Pressable accessibilityLabel="Tüm filtreleri kaldır" onPress={() => { const cleared = { ...emptyFilters(), category: filters.category }; setFilters(cleared); setDraft(cleared); }}><Text style={styles.clearInline}>Temizle</Text></Pressable></ScrollView> : null}

    <View style={styles.resultRow}><View><Text style={styles.resultTitle}>{activeCategory.label}</Text><Text style={styles.result}>{activeCount > 0 ? results.length : totalActive !== undefined && totalActive >= 5001 ? '5000+' : (totalActive ?? results.length)} ilan bulundu</Text></View><Text style={styles.updated}>Son güncelleme: şimdi</Text></View>
    <View style={styles.columnHeader}><Text style={styles.columnListing}>İLAN BİLGİLERİ</Text><Text style={styles.columnPrice}>FİYAT / TARİH</Text></View>
    <GuideTarget id="listings.results" style={styles.resultsGuide}><FlatList data={results} keyExtractor={(item) => item.id} renderItem={({ item }) => <ListingCard listing={item} horizontal onPress={() => router.push(`/listing/${item.id}`)} />} contentContainerStyle={styles.list} ItemSeparatorComponent={() => <View style={styles.separator} />} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={5} showsVerticalScrollIndicator={false} onEndReachedThreshold={0.6} onEndReached={() => { if (!isSearchActive && listingFeed.canLoadMore) listingFeed.loadMore(20); }} ListFooterComponent={!isSearchActive && listingFeed.isLoadingMore ? <View style={styles.footerLoad}><ActivityIndicator color={colors.brandBlue} /></View> : (!isSearchActive && listingFeed.canLoadMore) ? <Pressable accessibilityLabel="Sonraki sayfa" onPress={() => listingFeed.loadMore(20)} style={styles.loadMore}><Text style={styles.loadMoreText}>Sonraki sayfa ▾</Text></Pressable> : null} ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>Bu ölçütlerde ilan bulunamadı.</Text><Text style={styles.emptyText}>Filtreleri değiştirerek yeniden arayın.</Text><Pressable accessibilityLabel="Filtreleri yeniden aç" onPress={openFilters} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Filtreleri Değiştir</Text></Pressable></View>} /></GuideTarget>

    <Modal visible={filterOpen} transparent animationType="fade" onRequestClose={() => setFilterOpen(false)}>
      <View style={styles.modalRow}><View style={[styles.drawer, { paddingTop: insets.top }]}><View style={styles.drawerHeader}><Pressable accessibilityLabel="Filtre panelini kapat" onPress={() => setFilterOpen(false)} style={styles.closeButton}><AppIcon name="back" size={19} color={colors.surface} /></Pressable><View><Text style={styles.drawerTitle}>Detaylı Arama</Text><Text style={styles.drawerSubtitle}>Kategori, marka, model ve fiyata göre filtrele</Text></View></View>
        <ScrollView contentContainerStyle={styles.drawerContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <AccordionSection id="category" title="Kategori" summary={draft.category === 'all' ? 'Tüm Kategoriler' : categoryMeta(draft.category).label} open={openSections.includes('category')} onToggle={() => setOpenSections(toggleSection(openSections, 'category'))}><MultiOptionList options={categoriesFor(marketAggregations).map((cat) => ({ value: cat, label: categoryMeta(cat as VehicleCategory).label, count: marketAggregations.filter((a) => (a.category ?? 'automobile') === cat).reduce((sum, a) => sum + a.count, 0) }))} values={draft.category === 'all' ? [] : [draft.category]} onToggle={(cat) => { const nextCat = (draft.category === cat ? 'all' : cat) as Filters['category']; setDraft({ ...draft, category: nextCat, brands: draft.brands.filter((b) => brandsFor(marketAggregations, nextCat).includes(b)), models: [] }); }} /></AccordionSection>
          <AccordionSection id="brand" title="Marka" summary={draft.brands.length ? `${draft.brands.length} marka seçildi` : 'Tüm Markalar'} open={openSections.includes('brand')} onToggle={() => setOpenSections(toggleSection(openSections, 'brand'))}><MultiOptionList options={brandsFor(marketAggregations, draft.category).map((brand) => ({ value: brand, label: brand, count: marketAggregations.filter((a) => catMatch(a, draft.category) && a.brand === brand).reduce((sum, a) => sum + a.count, 0) }))} values={draft.brands} onToggle={(brand) => setDraft({ ...draft, brands: toggleValue(draft.brands, brand), models: draft.models.filter((model) => modelsForBrands(marketAggregations, toggleValue(draft.brands, brand), draft.category).includes(model)) })} /></AccordionSection>
          <AccordionSection id="model" title="Model" summary={draft.models.length ? `${draft.models.length} model seçildi` : 'Tüm Modeller'} open={openSections.includes('model')} onToggle={() => setOpenSections(toggleSection(openSections, 'model'))}><MultiOptionList options={modelsForBrands(marketAggregations, draft.brands, draft.category).map((model) => ({ value: model, label: model, count: marketAggregations.filter((a) => catMatch(a, draft.category) && (!draft.brands.length || draft.brands.includes(a.brand)) && a.model === model).reduce((sum, a) => sum + a.count, 0) }))} values={draft.models} onToggle={(model) => setDraft({ ...draft, models: toggleValue(draft.models, model) })} emptyText="Model görmek için en az bir marka seçin." /></AccordionSection>
          <AccordionSection id="price" title="Fiyat" summary={rangeSummary(draft.minPrice, draft.maxPrice, '₺')} open={openSections.includes('price')} onToggle={() => setOpenSections(toggleSection(openSections, 'price'))}><Text style={styles.marketRange}>{priceBounds ? `Seçiminizde: ${formatNumeric(priceBounds.min)} ₺ – ${formatNumeric(priceBounds.max)} ₺` : 'Bu seçimde ilan bulunmuyor.'}</Text><View style={styles.rangeRow}><DrawerInput label="En düşük fiyat" placeholder={priceBounds ? formatNumeric(priceBounds.min) : 'En düşük ₺'} value={draft.minPrice} onChangeText={(minPrice) => setDraft({ ...draft, minPrice })} numeric /><DrawerInput label="En yüksek fiyat" placeholder={priceBounds ? formatNumeric(priceBounds.max) : 'En yüksek ₺'} value={draft.maxPrice} onChangeText={(maxPrice) => setDraft({ ...draft, maxPrice })} numeric /></View></AccordionSection>
        </ScrollView>
        <View style={[styles.drawerFooter, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}><Pressable accessibilityLabel="Filtreleri temizle" onPress={clearFilters} style={styles.resetButton}><Text style={styles.resetText}>Temizle</Text></Pressable><Pressable accessibilityLabel="Filtreleri uygula ve ilanları göster" onPress={applyFilters} style={styles.showButton}><Text style={styles.showText}>{draftResults.length} İlanı Göster</Text></Pressable></View>
      </View><Pressable accessibilityLabel="Filtre paneli dışını kapat" onPress={() => setFilterOpen(false)} style={styles.scrim} /></View>
    </Modal>
  </View>;
}

function filterListings(listings: Listing[], filters: Filters, query: string) {
  const q = query.trim().toLocaleLowerCase(runtimeLocaleTag());
  const minPrice = Number(filters.minPrice) || 0;
  const maxPrice = Number(filters.maxPrice) || Infinity;
  return listings
    .filter((item) => categoryMatches(item, filters.category))
    .filter((item) => !filters.brands.length || filters.brands.includes(item.brand))
    .filter((item) => !filters.models.length || filters.models.includes(item.model))
    .filter((item) => item.price >= minPrice && item.price <= maxPrice)
    .filter((item) => !q || `${item.title ?? ''} ${item.brand} ${item.model} ${item.trim} ${item.location} ${item.vehicleId}`.toLocaleLowerCase(runtimeLocaleTag()).includes(q));
}
function sortListings(items: Listing[], sort: SortMode, now: number) { return [...items].sort((a, b) => sort === 'priceLow' ? a.price - b.price : sort === 'newest' ? Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? '') : Number(isListingPromoted(b, now)) - Number(isListingPromoted(a, now))); }
function categoryMatches(item: Listing, category: Filters['category']) { return category === 'all' || (item.category ?? 'automobile') === category; }
function catMatch(a: any, category: Filters['category']) { return category === 'all' || (a.category ?? 'automobile') === category; }
function categoriesFor(aggs: any[]) { return [...new Set(aggs.map((a) => a.category ?? 'automobile'))]; }
function brandsFor(aggs: any[], category: Filters['category'] = 'all') { return [...new Set(aggs.filter((a) => catMatch(a, category)).map((a) => a.brand))].sort((a, b) => a.localeCompare(b, 'tr')); }
function modelsForBrands(aggs: any[], brands: string[], category: Filters['category'] = 'all') { if (!brands.length) return []; return [...new Set(aggs.filter((a) => catMatch(a, category) && brands.includes(a.brand)).map((a) => a.model))].sort((a, b) => a.localeCompare(b, 'tr')); }
function countFilters(filters: Filters) { return filters.brands.length + filters.models.length + (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0); }
function filterSummaries(filters: Filters) { const values: string[] = [...filters.brands, ...filters.models]; if (filters.minPrice) values.push(`Min ${filters.minPrice} ₺`); if (filters.maxPrice) values.push(`Max ${filters.maxPrice} ₺`); return values; }
function formatNumeric(value: number) { return new Intl.NumberFormat(runtimeLocaleTag()).format(value); }
function toggleSection(sections: AccordionKey[], id: AccordionKey) { return sections.includes(id) ? sections.filter((item) => item !== id) : [...sections, id]; }
function toggleValue(values: string[], value: string) { return values.includes(value) ? values.filter((item) => item !== value) : [...values, value]; }
function rangeSummary(min: string, max: string, suffix = '') { if (!min && !max) return 'Tümü'; return `${min || '…'} – ${max || '…'} ${suffix}`.trim(); }

function AccordionSection({ title, summary, open, onToggle, children }: { id: AccordionKey; title: string; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode }) { return <View style={styles.accordion}><Pressable accessibilityLabel={`${title} filtresini ${open ? 'kapat' : 'aç'}`} onPress={onToggle} style={styles.accordionHeader}><View style={styles.accordionCopy}><Text style={styles.filterSectionTitle}>{title.toLocaleUpperCase(runtimeLocaleTag())}</Text><Text style={styles.accordionSummary} numberOfLines={1}>{summary}</Text></View><AppIcon name={open ? 'down' : 'right'} size={15} color={colors.brandBlue} /></Pressable>{open ? <View style={styles.accordionBody}>{children}</View> : null}</View>; }
function MultiOptionList({ options, values, onToggle, emptyText }: { options: { value: string; label: string; count?: number }[]; values: string[]; onToggle: (value: string) => void; emptyText?: string }) { if (!options.length) return <Text style={styles.optionEmpty}>{emptyText ?? 'Seçenek bulunamadı.'}</Text>; return <View style={styles.optionList}>{options.map((option) => { const selected = values.includes(option.value); return <Pressable accessibilityLabel={`${option.label} çoklu filtre seçeneği`} key={option.value} onPress={() => onToggle(option.value)} style={styles.optionRow}><View style={[styles.checkbox, selected && styles.checkboxSelected]}>{selected ? <Text style={styles.checkmark}>✓</Text> : null}</View><Text style={styles.optionLabel}>{option.label}</Text>{option.count !== undefined ? <Text style={styles.optionCount}>{option.count}</Text> : null}</Pressable>; })}</View>; }
function DrawerInput({ label, placeholder = label, value, onChangeText, numeric = false }: { label: string; placeholder?: string; value: string; onChangeText: (value: string) => void; numeric?: boolean }) { return <TextInput accessibilityLabel={label} value={value} onChangeText={(text) => onChangeText(numeric ? text.replace(/[^0-9]/g, '') : text)} placeholder={placeholder} placeholderTextColor={colors.subtle} keyboardType={numeric ? 'number-pad' : 'default'} style={styles.drawerInput} />; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  resultsGuide: { flex: 1 },
  marketTabs: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  marketTab: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  marketTabActive: { borderBottomColor: colors.brandBlue },
  marketTabText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  marketTabTextActive: { color: colors.brandBlue, fontWeight: '900' },
  searchBar: { flexDirection: 'row', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, search: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: '#FAFAFA' }, input: { flex: 1, paddingHorizontal: spacing.sm, color: colors.text, fontSize: 11 }, filterButton: { width: 74, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.brandBlue }, filterButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900' }, filterBadge: { position: 'absolute', right: 4, top: 3, minWidth: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }, filterBadgeText: { color: colors.ink, fontSize: 7, fontWeight: '900' },
  breadcrumb: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: '#F0F0F0' }, breadcrumbText: { color: colors.brandBlue, fontSize: 8, fontWeight: '700' }, activeScroller: { flexGrow: 0, backgroundColor: colors.surface }, activeFilters: { minHeight: 45, alignItems: 'center', gap: 5, paddingHorizontal: spacing.lg }, activeLabel: { color: colors.muted, fontSize: 6, fontWeight: '900', marginRight: 3 }, activeChip: { paddingHorizontal: 7, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, activeChipText: { color: colors.ink, fontSize: 7, fontWeight: '800' }, clearInline: { color: colors.danger, fontSize: 7, fontWeight: '800', marginLeft: 5 },
  toolbar: { height: 47, flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, tool: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRightWidth: 1, borderRightColor: colors.border }, toolText: { color: colors.text, fontSize: 8, fontWeight: '700' }, resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: spacing.lg, paddingVertical: spacing.md }, resultTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, result: { color: colors.muted, fontSize: 8, marginTop: 3 }, updated: { color: colors.subtle, fontSize: 6 }, columnHeader: { height: 30, flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.lg, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, columnListing: { flex: 1, color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 }, columnPrice: { color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 }, list: { marginHorizontal: spacing.lg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border, paddingBottom: 100 }, separator: { height: 1, backgroundColor: colors.border }, footerLoad: { paddingVertical: spacing.lg, alignItems: 'center' }, loadMore: { margin: spacing.md, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, loadMoreText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, empty: { alignItems: 'center', padding: spacing.xxxl, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, emptyText: { color: colors.muted, fontSize: 8, marginTop: spacing.sm }, emptyButton: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.lg, backgroundColor: colors.brandBlue }, emptyButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  modalRow: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.5)' }, drawer: { width: '88%', height: '100%', backgroundColor: colors.background }, scrim: { flex: 1 }, drawerHeader: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: '#2D2D2D' }, closeButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm }, drawerTitle: { color: colors.surface, fontSize: 15, fontWeight: '900' }, drawerSubtitle: { color: '#BDBDBD', fontSize: 7, marginTop: 2 }, drawerContent: { paddingBottom: spacing.xl }, accordion: { marginTop: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, accordionHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg }, accordionCopy: { flex: 1 }, filterSectionTitle: { color: colors.ink, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, accordionSummary: { color: colors.muted, fontSize: 8, marginTop: 4 }, accordionBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, borderTopWidth: 1, borderTopColor: '#EEEEEE' }, subFilterTitle: { color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 4 }, marketRange: { color: colors.brandBlue, fontSize: 8, fontWeight: '800', marginTop: spacing.md, padding: spacing.sm, backgroundColor: '#F2F7F9' }, optionList: { borderTopWidth: 1, borderTopColor: colors.border }, optionRow: { minHeight: 39, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EEEEEE' }, radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandBlue }, checkbox: { width: 17, height: 17, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' }, checkboxSelected: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, checkmark: { color: colors.surface, fontSize: 10, fontWeight: '900' }, optionLabel: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '700', marginLeft: spacing.sm }, optionCount: { color: colors.subtle, fontSize: 8 }, optionEmpty: { color: colors.muted, fontSize: 8, paddingVertical: spacing.lg, textAlign: 'center' }, rangeRow: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.md }, drawerInput: { flex: 1, height: 42, marginTop: spacing.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA', color: colors.text, fontSize: 9 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: spacing.md }, chip: { minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA' }, chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' }, chipText: { color: colors.muted, fontSize: 8, fontWeight: '700' }, chipTextActive: { color: colors.brandBlue, fontWeight: '900' }, drawerFooter: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, resetButton: { width: 78, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.ink }, resetText: { color: colors.ink, fontSize: 9, fontWeight: '800' }, showButton: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, showText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
});
