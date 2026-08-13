import { useMemo, useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppIcon } from '@/components/ui/AppIcon';
import { AssetCanvas } from '@/components/3d/AssetCanvas';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BottomTabBar } from '@/components/ui/BottomTabBar';
import { colors, spacing } from '@/constants/theme';
import { classifiedSections, ClassifiedSection } from '@/data/classifieds';
import { formatPrice } from '@/data/mock';
import { useClassifiedListings } from '@/hooks/useClassifiedData';

type SortMode = 'recommended' | 'newest' | 'priceLow';
type Filters = { category: string; city: string; district: string; minPrice: string; maxPrice: string; attrs: Record<string, string[]> };
const blankFilters = (category = ''): Filters => ({ category, city: '', district: '', minPrice: '', maxPrice: '', attrs: {} });

const ATTR_KEYS: Record<ClassifiedSection, string[]> = {
  rental: ['Marka', 'Yakıt', 'Vites'],
};

const splitCity = (location: string) => location.split(',')[0]?.trim() ?? '';
const splitDistrict = (location: string) => location.split(',')[1]?.trim() ?? '';
const attrValue = (item: { attributes: { label: string; value: string }[] }, key: string) => item.attributes.find((a) => a.label === key)?.value;

export function ClassifiedSectionScreen({ section, initialCategory = '', embedded = false }: { section: ClassifiedSection; initialCategory?: string; embedded?: boolean }) {
  const router = useRouter();
  const meta = classifiedSections[section];
  const allListings = useClassifiedListings();
  const source = useMemo(() => allListings.filter((item) => item.section === section), [allListings, section]);
  const attrKeys = ATTR_KEYS[section];

  const validInitial = meta.categories.some((item) => item.id === initialCategory) ? initialCategory : '';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortMode>('recommended');
  const [filters, setFilters] = useState<Filters>(blankFilters(validInitial));
  const [draft, setDraft] = useState<Filters>(blankFilters(validInitial));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openSections, setOpenSections] = useState<string[]>(['Kategori']);

  const cities = useMemo(() => [...new Set(source.map((item) => splitCity(item.location)))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr')), [source]);
  const districts = useMemo(() => draft.city ? [...new Set(source.filter((item) => splitCity(item.location) === draft.city).map((item) => splitDistrict(item.location)))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr')) : [], [source, draft.city]);

  const filterOne = (item: (typeof source)[number], f: Filters, q: string) => {
    if (f.category && item.category !== f.category) return false;
    if (f.city && splitCity(item.location) !== f.city) return false;
    if (f.district && splitDistrict(item.location) !== f.district) return false;
    const min = Number(f.minPrice) || 0; const max = Number(f.maxPrice) || Infinity;
    if (item.price < min || item.price > max) return false;
    for (const key of attrKeys) {
      const selected = f.attrs[key] ?? [];
      if (selected.length && !selected.includes(attrValue(item, key) ?? '')) return false;
    }
    if (q && !`${item.title} ${item.location} ${item.attributes.map((a) => a.value).join(' ')}`.toLocaleLowerCase('tr-TR').includes(q)) return false;
    return true;
  };

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    const list = source.filter((item) => filterOne(item, filters, q));
    return list.sort((a, b) => sort === 'priceLow' ? a.price - b.price : sort === 'newest' ? (b.publishedAtMs ?? 0) - (a.publishedAtMs ?? 0) : Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }, [source, filters, query, sort]);

  const draftCount = useMemo(() => source.filter((item) => filterOne(item, draft, query.trim().toLocaleLowerCase('tr-TR'))).length, [source, draft, query]);
  const activeCount = (filters.category ? 1 : 0) + (filters.city ? 1 : 0) + (filters.district ? 1 : 0) + (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0) + attrKeys.reduce((n, k) => n + (filters.attrs[k]?.length ?? 0), 0);

  const openFilters = () => { setDraft(filters); setDrawerOpen(true); };
  const applyFilters = () => { setFilters(draft); setDrawerOpen(false); };
  const toggleAttr = (key: string, value: string) => setDraft((d) => { const cur = d.attrs[key] ?? []; const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]; return { ...d, attrs: { ...d.attrs, [key]: next } }; });
  const toggleSection = (id: string) => setOpenSections((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
  const attrOptions = (key: string) => { const counts = new Map<string, number>(); source.forEach((item) => { const v = attrValue(item, key); if (v) counts.set(v, (counts.get(v) ?? 0) + 1); }); return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'tr')); };

  const summaryChips = useMemo(() => { const c: string[] = []; if (filters.category) c.push(meta.categories.find((x) => x.id === filters.category)?.label ?? ''); if (filters.city) c.push(filters.city); if (filters.district) c.push(filters.district); if (filters.minPrice) c.push(`Min ${filters.minPrice} ₺`); if (filters.maxPrice) c.push(`Max ${filters.maxPrice} ₺`); attrKeys.forEach((k) => (filters.attrs[k] ?? []).forEach((v) => c.push(v))); return c; }, [filters]);

  const renderCard = ({ item }: { item: (typeof source)[number] }) => (
    <Pressable accessibilityLabel={`${item.title} ilanını aç`} onPress={() => router.push(`/classified/${item.id}`)} style={styles.card}>
      <View style={styles.visual}>{item.photoUrls?.[0] ? <Image source={{ uri: item.photoUrls[0] }} resizeMode="cover" style={styles.visualImage} /> : <AssetCanvas section={item.section} category={item.category} brand={item.title} autoRotate style={styles.visualImage} />}{item.featured ? <Text style={styles.featured}>ÖNE ÇIKAN</Text> : null}</View>
      <View style={styles.cardCopy}>
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{item.attributes.slice(0, 3).map((a) => `${a.value}`).join(' · ')}</Text>
        <View style={styles.locationRow}><AppIcon name="location" size={11} color={colors.brandBlue} /><Text style={styles.location}>{item.location}</Text></View>
      </View>
      <View style={styles.priceBox}><Text style={styles.price}>{formatPrice(item.price)}</Text>{item.priceSuffix ? <Text style={styles.priceSuffix}>{item.priceSuffix}</Text> : null}<Text style={styles.cardTime}>{item.postedAt}</Text></View>
    </Pressable>
  );

  return <View style={styles.screen}>
    {embedded ? null : <MarketHeader title={meta.label} compact onBack={() => router.back()} />}
    <View style={styles.searchBar}><View style={styles.search}><AppIcon name="search" size={16} color={colors.muted} /><TextInput accessibilityLabel="İlanlarda ara" value={query} onChangeText={setQuery} placeholder="Kelime, konum veya özellik ara" placeholderTextColor={colors.subtle} style={styles.input} /></View><Pressable accessibilityLabel="Filtre panelini aç" onPress={openFilters} style={styles.filterButton}><AppIcon name="filter" size={15} color={colors.surface} /><Text style={styles.filterButtonText}>FİLTRE</Text>{activeCount ? <View style={styles.badge}><Text style={styles.badgeText}>{activeCount}</Text></View> : null}</Pressable></View>
    {activeCount ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller} contentContainerStyle={styles.chips}><Text style={styles.chipLabel}>AKTİF</Text>{summaryChips.map((chip, i) => <View key={`${chip}-${i}`} style={styles.chip}><Text style={styles.chipText}>{chip}</Text></View>)}<Pressable accessibilityLabel="Filtreleri temizle" onPress={() => { const c = blankFilters(); setFilters(c); setDraft(c); }}><Text style={styles.clearChip}>Temizle</Text></Pressable></ScrollView> : null}

    <View style={styles.resultRow}><View><Text style={styles.resultTitle}>{filters.category ? meta.categories.find((x) => x.id === filters.category)?.label : `Tüm ${meta.shortLabel} İlanları`}</Text><Text style={styles.resultCount}>{results.length} ilan bulundu</Text></View></View>
    <View style={styles.columnHeader}><Text style={styles.columnMain}>İLAN BİLGİLERİ</Text><Text style={styles.columnPrice}>FİYAT</Text></View>
    <FlatList data={results.slice(0, 4)} keyExtractor={(item) => item.id} renderItem={renderCard} contentContainerStyle={styles.list} ItemSeparatorComponent={() => <View style={styles.separator} />} showsVerticalScrollIndicator={false} ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>Bu ölçütlerde ilan bulunamadı.</Text><Text style={styles.emptyText}>Filtreleri değiştirerek yeniden arayın.</Text></View>} ListFooterComponent={results.length > 4 ? <View style={{ padding: 12, alignItems: 'center' }}><Text style={{ color: colors.muted, fontSize: 12, fontWeight: '500' }}>+ {results.length - 4} ilan daha var (3D limiti nedeniyle gizlendi)</Text></View> : null} />

    <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
      <View style={styles.modalRow}><View style={styles.drawer}>
        <View style={styles.drawerHeader}><Pressable accessibilityLabel="Kapat" onPress={() => setDrawerOpen(false)} style={styles.close}><AppIcon name="back" size={18} color={colors.surface} /></Pressable><View><Text style={styles.drawerTitle}>Detaylı Arama</Text><Text style={styles.drawerSubtitle}>{meta.label} filtreleri</Text></View></View>
        <ScrollView contentContainerStyle={styles.drawerContent} keyboardShouldPersistTaps="handled">
          <Accordion id="Kategori" open={openSections.includes('Kategori')} onToggle={() => toggleSection('Kategori')} summary={draft.category ? meta.categories.find((x) => x.id === draft.category)?.label ?? 'Tümü' : 'Tümü'}>
            <OptionList options={[{ value: '', label: 'Tümü', count: source.length }, ...meta.categories.map((cat) => ({ value: cat.id, label: cat.label, count: source.filter((i) => i.category === cat.id).length }))]} value={draft.category} onChange={(category) => setDraft({ ...draft, category })} />
          </Accordion>
          <Accordion id="İl / İlçe" open={openSections.includes('İl / İlçe')} onToggle={() => toggleSection('İl / İlçe')} summary={draft.city ? `${draft.city}${draft.district ? ` · ${draft.district}` : ''}` : 'Tüm Türkiye'}>
            <Text style={styles.subTitle}>İL</Text>
            <OptionList options={[{ value: '', label: 'Tüm Türkiye' }, ...cities.map((c) => ({ value: c, label: c, count: source.filter((i) => splitCity(i.location) === c).length }))]} value={draft.city} onChange={(city) => setDraft({ ...draft, city, district: '' })} />
            {draft.city && districts.length ? <><Text style={styles.subTitle}>İLÇE</Text><OptionList options={[{ value: '', label: 'Tümü' }, ...districts.map((d) => ({ value: d, label: d }))]} value={draft.district} onChange={(district) => setDraft({ ...draft, district })} /></> : null}
          </Accordion>
          <Accordion id="Fiyat" open={openSections.includes('Fiyat')} onToggle={() => toggleSection('Fiyat')} summary={draft.minPrice || draft.maxPrice ? `${draft.minPrice || '…'} – ${draft.maxPrice || '…'} ₺` : 'Tümü'}>
            <View style={styles.range}><DrawerInput label="En düşük" value={draft.minPrice} onChange={(minPrice) => setDraft({ ...draft, minPrice })} /><DrawerInput label="En yüksek" value={draft.maxPrice} onChange={(maxPrice) => setDraft({ ...draft, maxPrice })} /></View>
          </Accordion>
          {attrKeys.map((key) => { const opts = attrOptions(key); if (!opts.length) return null; const selected = draft.attrs[key] ?? []; return (
            <Accordion key={key} id={key} open={openSections.includes(key)} onToggle={() => toggleSection(key)} summary={selected.length ? (selected.length <= 2 ? selected.join(', ') : `${selected.length} seçim`) : 'Tümü'}>
              <MultiOptionList options={opts.map(([value, count]) => ({ value, label: value, count }))} values={selected} onToggle={(v) => toggleAttr(key, v)} />
            </Accordion>
          ); })}
        </ScrollView>
        <View style={styles.drawerFooter}><Pressable accessibilityLabel="Temizle" onPress={() => setDraft(blankFilters())} style={styles.reset}><Text style={styles.resetText}>Temizle</Text></Pressable><Pressable accessibilityLabel="İlanları göster" onPress={applyFilters} style={styles.apply}><Text style={styles.applyText}>{draftCount} İlanı Göster</Text></Pressable></View>
      </View><Pressable accessibilityLabel="Kapat" onPress={() => setDrawerOpen(false)} style={styles.scrim} /></View>
    </Modal>
    {embedded ? null : <BottomTabBar />}
  </View>;
}

function Accordion({ id, open, onToggle, summary, children }: { id: string; open: boolean; onToggle: () => void; summary: string; children: React.ReactNode }) {
  return <View style={styles.accordion}><Pressable accessibilityLabel={`${id} filtresi`} onPress={onToggle} style={styles.accordionHeader}><View style={styles.accordionCopy}><Text style={styles.accordionTitle}>{id.toLocaleUpperCase('tr-TR')}</Text><Text style={styles.accordionSummary} numberOfLines={1}>{summary}</Text></View><AppIcon name={open ? 'down' : 'right'} size={14} color={colors.brandBlue} /></Pressable>{open ? <View style={styles.accordionBody}>{children}</View> : null}</View>;
}
function OptionList({ options, value, onChange }: { options: { value: string; label: string; count?: number }[]; value: string; onChange: (value: string) => void }) {
  return <View>{options.map((o) => <Pressable accessibilityLabel={o.label} key={o.value} onPress={() => onChange(o.value)} style={styles.optionRow}><View style={styles.radio}>{value === o.value ? <View style={styles.radioDot} /> : null}</View><Text style={styles.optionLabel}>{o.label}</Text>{o.count !== undefined ? <Text style={styles.optionCount}>{o.count}</Text> : null}</Pressable>)}</View>;
}
function MultiOptionList({ options, values, onToggle }: { options: { value: string; label: string; count?: number }[]; values: string[]; onToggle: (value: string) => void }) {
  return <View>{options.map((o) => { const sel = values.includes(o.value); return <Pressable accessibilityLabel={o.label} key={o.value} onPress={() => onToggle(o.value)} style={styles.optionRow}><View style={[styles.checkbox, sel && styles.checkboxOn]}>{sel ? <Text style={styles.check}>✓</Text> : null}</View><Text style={styles.optionLabel}>{o.label}</Text>{o.count !== undefined ? <Text style={styles.optionCount}>{o.count}</Text> : null}</Pressable>; })}</View>;
}
function DrawerInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <TextInput accessibilityLabel={label} value={value} onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))} placeholder={label} placeholderTextColor={colors.subtle} keyboardType="number-pad" style={styles.drawerInput} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  searchBar: { flexDirection: 'row', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  search: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: '#FAFAFA' },
  input: { flex: 1, paddingHorizontal: spacing.sm, color: colors.text, fontSize: 11 },
  filterButton: { width: 74, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.brandBlue },
  filterButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  badge: { position: 'absolute', right: 4, top: 3, minWidth: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  badgeText: { color: colors.ink, fontSize: 7, fontWeight: '900' },
  chipScroller: { flexGrow: 0, backgroundColor: colors.surface }, chips: { minHeight: 44, alignItems: 'center', gap: 5, paddingHorizontal: spacing.lg }, chipLabel: { color: colors.muted, fontSize: 6, fontWeight: '900', marginRight: 3 },
  chip: { paddingHorizontal: 7, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, chipText: { color: colors.ink, fontSize: 7, fontWeight: '800' }, clearChip: { color: colors.danger, fontSize: 7, fontWeight: '800', marginLeft: 5 },
  toolbar: { height: 47, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, tool: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRightWidth: 1, borderRightColor: colors.border }, toolText: { color: colors.text, fontSize: 8, fontWeight: '700' },
  resultRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md }, resultTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, resultCount: { color: colors.muted, fontSize: 8, marginTop: 3 },
  columnHeader: { height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: spacing.lg, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, columnMain: { color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 }, columnPrice: { color: colors.muted, fontSize: 6, fontWeight: '900', letterSpacing: 0.5 },
  list: { marginHorizontal: spacing.lg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border, paddingBottom: 100 }, separator: { height: 1, backgroundColor: colors.border },
  card: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, backgroundColor: colors.surface },
  visual: { width: 96, height: 72, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, visualImage: { width: 96, height: 72 }, visualEyebrow: { color: colors.primaryDark, fontSize: 6, fontWeight: '900' }, visualMonogram: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, featured: { position: 'absolute', left: 3, top: 3, paddingHorizontal: 4, paddingVertical: 2, color: colors.ink, fontSize: 6, fontWeight: '900', backgroundColor: colors.primary },
  cardCopy: { flex: 1, marginLeft: spacing.md }, cardTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' }, cardMeta: { color: colors.muted, fontSize: 8, marginTop: 4 }, locationRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 5 }, location: { color: colors.brandBlue, fontSize: 8, fontWeight: '600' },
  priceBox: { alignItems: 'flex-end', marginLeft: spacing.sm }, price: { color: colors.brandBlue, fontSize: 13, fontWeight: '900' }, priceSuffix: { color: colors.muted, fontSize: 7, marginTop: 2 }, cardTime: { color: colors.subtle, fontSize: 6, marginTop: 6 },
  empty: { alignItems: 'center', padding: spacing.xxxl, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, emptyText: { color: colors.muted, fontSize: 8, marginTop: spacing.sm },
  modalRow: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.5)' }, drawer: { width: '88%', height: '100%', backgroundColor: colors.background }, scrim: { flex: 1 },
  drawerHeader: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: '#2D2D2D' }, close: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm }, drawerTitle: { color: colors.surface, fontSize: 15, fontWeight: '900' }, drawerSubtitle: { color: '#BDBDBD', fontSize: 7, marginTop: 2 },
  drawerContent: { paddingBottom: spacing.xl },
  accordion: { marginTop: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, accordionHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg }, accordionCopy: { flex: 1 }, accordionTitle: { color: colors.ink, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, accordionSummary: { color: colors.muted, fontSize: 8, marginTop: 4 }, accordionBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderTopWidth: 1, borderTopColor: '#EEEEEE' },
  subTitle: { color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 4 },
  optionRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EEEEEE' }, radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandBlue }, checkbox: { width: 17, height: 17, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' }, checkboxOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, check: { color: colors.surface, fontSize: 10, fontWeight: '900' }, optionLabel: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '700', marginLeft: spacing.sm }, optionCount: { color: colors.subtle, fontSize: 8 },
  range: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.md }, drawerInput: { flex: 1, height: 42, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA', color: colors.text, fontSize: 10 },
  drawerFooter: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, reset: { width: 78, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.ink }, resetText: { color: colors.ink, fontSize: 9, fontWeight: '800' }, apply: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, applyText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
});
