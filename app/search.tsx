import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BottomTabBar } from '@/components/ui/BottomTabBar';
import { colors, spacing } from '@/constants/theme';
import { ClassifiedListing, classifiedSections, ClassifiedSection } from '@/data/classifieds';
import { formatPrice } from '@/data/mock';
import { useClassifiedListings } from '@/hooks/useClassifiedData';
import { useAllListings } from '@/hooks/useMarketData';
import { Listing } from '@/types/market';

type Scope = 'all' | 'vehicle' | ClassifiedSection;
type SearchRow =
  | { kind: 'header'; id: string; title: string; count: number }
  | { kind: 'vehicle'; id: string; item: Listing }
  | { kind: 'classified'; id: string; item: ClassifiedListing };
const scopes: { id: Scope; label: string }[] = [
  { id: 'all', label: 'Tümü' }, { id: 'vehicle', label: 'Vasıta' }, { id: 'rental', label: 'Araç Kiralama' },
];

export default function GlobalSearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const vehicles = useAllListings();
  const allClassifieds = useClassifiedListings();
  const [query, setQuery] = useState(params.q ?? '');
  const [scope, setScope] = useState<Scope>('all');
  const normalized = query.trim().toLocaleLowerCase('tr-TR');

  const vehicleResults = useMemo(() => {
    if (!['all', 'vehicle'].includes(scope)) return [];
    return vehicles.filter((item) => !normalized || `${item.brand} ${item.model} ${item.trim} ${item.categoryLabel} ${item.location} ${item.id}`.toLocaleLowerCase('tr-TR').includes(normalized));
  }, [normalized, scope, vehicles]);
  const classifiedResults = useMemo(() => allClassifieds.filter((item) => classifiedSections[item.section]).filter((item) => scope === 'all' || item.section === scope).filter((item) => !normalized || `${item.title} ${item.location} ${classifiedSections[item.section].label} ${item.attributes.map((a) => a.value).join(' ')}`.toLocaleLowerCase('tr-TR').includes(normalized)), [allClassifieds, normalized, scope]);
  const total = vehicleResults.length + classifiedResults.length;
  const rows = useMemo<SearchRow[]>(() => {
    const result: SearchRow[] = [];
    if (vehicleResults.length) {
      result.push({ kind: 'header', id: 'header-vehicle', title: 'Vasıta', count: vehicleResults.length });
      result.push(...vehicleResults.map((item) => ({ kind: 'vehicle' as const, id: `vehicle-${item.id}`, item })));
    }
    if (classifiedResults.length) {
      result.push({ kind: 'header', id: 'header-rental', title: classifiedSections.rental.label, count: classifiedResults.length });
      result.push(...classifiedResults.map((item) => ({ kind: 'classified' as const, id: `classified-${item.id}`, item })));
    }
    return result;
  }, [classifiedResults, vehicleResults]);

  return <View style={styles.screen}>
    <MarketHeader title="Tüm İlanlarda Ara" compact onBack={() => router.back()} />
    <View style={styles.searchBar}><AppIcon name="search" size={18} color={colors.muted} /><TextInput accessibilityLabel="Tüm ilanlarda arama" autoFocus={!params.q} value={query} onChangeText={setQuery} placeholder="Kelime, kategori, marka veya ilan no" placeholderTextColor={colors.subtle} style={styles.input} /><Pressable accessibilityLabel="Aramayı temizle" onPress={() => setQuery('')} style={styles.clear}><Text style={styles.clearText}>TEMİZLE</Text></Pressable></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopes}>{scopes.map((item) => <Pressable accessibilityLabel={`${item.label} ilanlarında ara`} key={item.id} onPress={() => setScope(item.id)} style={[styles.scope, scope === item.id && styles.scopeActive]}><Text style={[styles.scopeText, scope === item.id && styles.scopeTextActive]}>{item.label}</Text></Pressable>)}</ScrollView>
    <View style={styles.resultStrip}><Text style={styles.resultText}>{normalized ? `“${query.trim()}” için ` : ''}{total} ilan bulundu</Text></View>
    <FlatList<SearchRow>
      data={rows}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      ListEmptyComponent={<View style={styles.empty}><AppIcon name="search" size={32} color={colors.subtle} /><Text style={styles.emptyTitle}>İlan bulunamadı</Text><Text style={styles.emptyText}>Arama kelimesini veya kategori seçimini değiştirin.</Text></View>}
      renderItem={({ item: row }) => {
        if (row.kind === 'header') return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{row.title}</Text><Text style={styles.sectionCount}>{row.count} ilan</Text></View>;
        if (row.kind === 'vehicle') { const item = row.item; return <Pressable accessibilityLabel={`${item.brand} ${item.model} ilanını aç`} onPress={() => router.push(`/listing/${item.id}`)} style={styles.result}><View style={styles.visual}><Text style={styles.visualLabel}>VASITA</Text><Text style={styles.visualMark}>{item.brand.slice(0, 2).toLocaleUpperCase('tr-TR')}</Text></View><View style={styles.copy}><Text style={styles.title} numberOfLines={2}>{item.brand} {item.model} {item.trim}</Text><Text style={styles.meta}>{item.year} · {item.fuel} · {item.transmission}</Text><Text style={styles.location}>{item.location}</Text></View><Text style={styles.price}>{formatPrice(item.price)}</Text></Pressable>; }
        const item = row.item; const meta = classifiedSections[item.section];
        return <Pressable accessibilityLabel={`${item.title} ilanını aç`} onPress={() => router.push(`/classified/${item.id}`)} style={styles.result}><View style={styles.visual}><Text style={styles.visualLabel}>{meta.shortLabel.toLocaleUpperCase('tr-TR')}</Text><Text style={styles.visualMark}>{item.monogram}</Text></View><View style={styles.copy}><Text style={styles.title} numberOfLines={2}>{item.title}</Text><Text style={styles.meta} numberOfLines={1}>{item.attributes.slice(0, 3).map((a) => a.value).join(' · ')}</Text><Text style={styles.location}>{item.location}</Text></View><View style={styles.priceWrap}><Text style={styles.price}>{formatPrice(item.price)}</Text>{item.priceSuffix ? <Text style={styles.suffix}>{item.priceSuffix}</Text> : null}</View></Pressable>;
      }}
    />
    <BottomTabBar />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, searchBar: { height: 50, flexDirection: 'row', alignItems: 'center', margin: spacing.md, marginBottom: 0, paddingLeft: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: colors.surface }, input: { flex: 1, height: '100%', paddingHorizontal: spacing.sm, color: colors.text, fontSize: 10 }, clear: { height: '100%', justifyContent: 'center', paddingHorizontal: spacing.md }, clearText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  scopes: { minHeight: 54, alignItems: 'center', gap: 6, paddingHorizontal: spacing.md }, scope: { height: 32, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, scopeActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' }, scopeText: { color: colors.muted, fontSize: 8, fontWeight: '700' }, scopeTextActive: { color: colors.brandBlue, fontWeight: '900' },
  resultStrip: { minHeight: 35, justifyContent: 'center', paddingHorizontal: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, resultText: { color: colors.muted, fontSize: 8, fontWeight: '800' }, content: { paddingHorizontal: spacing.lg, paddingBottom: 90 }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg, marginBottom: spacing.sm }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, sectionCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  result: { minHeight: 104, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, backgroundColor: colors.surface }, visual: { width: 82, height: 82, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, visualLabel: { position: 'absolute', left: 5, top: 5, color: colors.subtle, fontSize: 5, fontWeight: '900' }, visualMark: { color: '#39424A', fontSize: 20, fontWeight: '300' }, copy: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: spacing.md }, title: { color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '900' }, meta: { color: colors.muted, fontSize: 7, marginTop: 5 }, location: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginTop: 6 }, priceWrap: { width: 75, alignItems: 'flex-end' }, price: { width: 78, color: colors.brandBlue, fontSize: 9, fontWeight: '900', textAlign: 'right' }, suffix: { color: colors.muted, fontSize: 6, marginTop: 3 },
  empty: { alignItems: 'center', paddingVertical: 70 }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 8, marginTop: 5 },
});
