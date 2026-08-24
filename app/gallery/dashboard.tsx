import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing, radius } from "@/constants/theme";
import { formatPrice } from '@/data/mock';
import { useGalleryDashboard, useGalleryDashboardMutations } from '@/hooks/api';

const percent = (value: number) => `%${Math.round(value * 100)}`;
const decimal = (value: number) => new Intl.NumberFormat(runtimeLocaleTag(), { maximumFractionDigits: 1 }).format(value);

export default function GalleryDashboardScreen() {
  const router = useRouter();
  const dashboard = useGalleryDashboard();
  const { bulkManageListings, publishAnnouncement, inviteVehicle } = useGalleryDashboardMutations();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [listingSearch, setListingSearch] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const selectedCount = selectedIds.length;

  const [filterBrand, setFilterBrand] = useState('Tümü');
  const [page, setPage] = useState(1);
  const itemsPerPage = 20;

  const uniqueBrands = useMemo(() => {
    if (!dashboard?.listings) return [];
    return ['Tümü', ...new Set(dashboard.listings.map((l) => (l as any).brand))].sort();
  }, [dashboard?.listings]);

  const filteredListings = useMemo(() => {
    if (!dashboard?.listings) return [];
    let list = dashboard.listings;
    if (filterBrand !== 'Tümü') {
      list = list.filter((l) => (l as any).brand === filterBrand);
    }
    if (listingSearch) {
      const q = listingSearch.toLowerCase();
      list = list.filter((l) => l.title.toLowerCase().includes(q) || (l as any).model?.toLowerCase().includes(q));
    }
    return list;
  }, [dashboard?.listings, listingSearch, filterBrand]);

  const totalPages = Math.ceil(filteredListings.length / itemsPerPage);
  const paginatedListings = useMemo(() => {
    const start = (page - 1) * itemsPerPage;
    return filteredListings.slice(start, start + itemsPerPage);
  }, [filteredListings, page]);

  const allSelected = Boolean(paginatedListings.length) && paginatedListings.every((listing) => selectedIds.includes(listing.id));
  const selectedListings = useMemo(() => dashboard?.listings.filter((listing) => selectedIds.includes(listing.id)) ?? [], [dashboard?.listings, selectedIds]);

  // Sayfayı başa al (arama veya filtre değişince)
  useMemo(() => setPage(1), [listingSearch, filterBrand]);

  if (dashboard === undefined) return <View style={styles.screen}><MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="loading" title="Galeri hazırlanıyor" description="Canlı performans ve envanter verileri getiriliyor." /></View></View>;
  if (dashboard === null) return <View style={styles.screen}><MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="empty" icon="lock" title="Önce galeri kurmalısın" description="Galeri kontrol merkezini açmak için galerini oluştur." actionLabel="Galeri Kur" onAction={() => router.push('/gallery/manage')} /></View></View>;

  const applyBulk = async (change: { priceChangePercent?: number; inspectionShared?: boolean }) => {
    if (!selectedIds.length || busy) return;
    setBusy(true); setMessage('');
    try {
      const result = await bulkManageListings({ listingGameIds: selectedIds, ...change });
      setMessage(`${result.updated} ilan güncellendi.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Toplu işlem tamamlanamadı.'); }
    finally { setBusy(false); }
  };
  const publish = async () => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const result = await publishAnnouncement({ message: announcement });
      setMessage(`Duyuru yayınlandı; ${result.notified} takipçiye bildirim gönderildi.`);
      setAnnouncement('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Duyuru yayınlanamadı.'); }
    finally { setBusy(false); }
  };
  const toggle = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, 20));
  const invite = async (requestId: string, vehicleGameId: string, marketValue: number, maxPrice: number) => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await inviteVehicle({ buyRequestId: requestId as any, vehicleGameId, price: Math.min(marketValue, maxPrice) });
      setMessage('Araç sahibine doğrudan alım teklifi gönderildi.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Alım teklifi gönderilemedi.'); }
    finally { setBusy(false); }
  };
  return <View style={styles.screen}>
    <MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.heroTop}><View><Text style={styles.eyebrow}>TIER {dashboard.gallery.tier} GALERİ</Text><Text style={styles.heroTitle}>{dashboard.gallery.name}</Text></View>{dashboard.gallery.verified ? <View style={styles.verified}><AppIcon name="verified" size={14} color={colors.success} /><Text style={styles.verifiedText}>DOĞRULANMIŞ</Text></View> : null}</View>
        <View style={styles.trustRow}><Text style={styles.trustValue}>{dashboard.gallery.trustScore}</Text><View style={styles.trustCopy}><Text style={styles.trustTitle}>Galeri güven puanı</Text><View style={styles.progress}><View style={[styles.progressFill, { width: `${dashboard.gallery.trustScore}%` }]} /></View></View></View>
        <Text style={styles.heroHint}>{dashboard.gallery.verified ? 'İlan doğruluğu, işlem geçmişi ve ekspertiz paylaşımı doğrulama eşiğini karşılıyor.' : '80 puan ve 5 başarılı satışta Doğrulanmış Galeri rozeti açılır.'}</Text>
      </View>

      <View style={styles.quickGrid}>
        <Quick label="Teklifler" value={`${dashboard.metrics.pendingDeals}`} onPress={() => router.push('/gallery/deals')} />
        <Quick label="Alım talebi" value={`${dashboard.metrics.activeBuyRequests}`} onPress={() => router.push('/buy-request/new')} />
        <Quick label="Vitrin" value={`${dashboard.capacity.showcase.used}/${dashboard.capacity.showcase.limit}`} onPress={() => router.push('/profile/showcase')} />
        <Quick label="Yarışma" value="♛" onPress={() => router.push('/garage-contest')} />
        <Quick label="Ayarlar" value={`T${dashboard.gallery.tier}`} onPress={() => router.push('/gallery/manage')} />
      </View>

      <SectionTitle title="Kapasite ve avantajlar" subtitle={`Azami komisyon %${Math.round(dashboard.capacity.maxCommissionRate * 100)}`} />
      <View style={styles.capCard}>
        <CapacityRow label="Galeri envanteri" cap={dashboard.capacity.inventory} />
        <CapacityRow label="Aktif konsinye" cap={dashboard.capacity.consignment} />
        <CapacityRow label="Vitrin araçları" cap={dashboard.capacity.showcase} last />
      </View>

      <View style={styles.sectionRow}>
        <SectionTitle title="Toplu ilan yönetimi" subtitle={`${selectedCount} seçili`} />
        <Pressable onPress={() => setSelectedIds(allSelected ? [] : paginatedListings.map((listing) => listing.id))}>
          <Text style={styles.selectAll}>{allSelected ? 'Sayfayı kaldır' : 'Sayfayı seç'}</Text>
        </Pressable>
      </View>
      <View style={styles.searchContainer}>
        <AppIcon name="search" size={16} color={colors.subtle} />
        <TextInput
          style={styles.searchInput}
          placeholder="İlan ara (Örn: Civic, A4)..."
          value={listingSearch}
          onChangeText={setListingSearch}
          placeholderTextColor={colors.subtle}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.xs }}>
        {uniqueBrands.map((brand: any) => (
          <Pressable key={brand} onPress={() => setFilterBrand(brand)} style={[styles.filterChip, filterBrand === brand && styles.filterChipActive]}>
            <Text style={[styles.filterChipText, filterBrand === brand && styles.filterChipTextActive]}>{brand}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {paginatedListings.length ? paginatedListings.map((listing) => <Pressable key={listing.id} onPress={() => toggle(listing.id)} style={[styles.listing, selectedIds.includes(listing.id) && styles.listingSelected]}><View style={[styles.checkbox, selectedIds.includes(listing.id) && styles.checkboxSelected]}>{selectedIds.includes(listing.id) ? <Text style={styles.check}>✓</Text> : null}</View><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{listing.title}</Text><Text style={styles.muted}>{listing.consignment ? 'Konsinye' : 'Galeri envanteri'} · {listing.inspectionShared ? 'Ekspertiz açık' : 'Ekspertiz kapalı'} · {listing.views} görüntüleme · {listing.favorites} favori</Text></View><Text style={styles.listingPrice}>{formatPrice(listing.price)}</Text></Pressable>) : <Empty text="Aktif galeri ilanı bulunmuyor." />}
      {totalPages > 1 && (
        <View style={styles.pagination}>
          <Pressable disabled={page === 1} onPress={() => setPage(page - 1)} style={[styles.pageButton, page === 1 && styles.pageButtonDisabled]}><Text style={styles.pageButtonText}>Önceki</Text></Pressable>
          <Text style={styles.pageText}>Sayfa {page} / {totalPages}</Text>
          <Pressable disabled={page === totalPages} onPress={() => setPage(page + 1)} style={[styles.pageButton, page === totalPages && styles.pageButtonDisabled]}><Text style={styles.pageButtonText}>Sonraki</Text></Pressable>
        </View>
      )}
      {selectedListings.length ? <View style={styles.bulkActions}><Pressable disabled={busy} onPress={() => applyBulk({ priceChangePercent: -5 })} style={styles.bulkButton}><Text style={styles.bulkText}>Fiyat -%5</Text></Pressable><Pressable disabled={busy} onPress={() => applyBulk({ priceChangePercent: 5 })} style={styles.bulkButton}><Text style={styles.bulkText}>Fiyat +%5</Text></Pressable><Pressable disabled={busy} onPress={() => applyBulk({ inspectionShared: true })} style={styles.bulkButton}><Text style={styles.bulkText}>Raporu Aç</Text></Pressable></View> : null}

      <SectionTitle title="Performans" subtitle="Canlı galeri verileri" />
      <View style={styles.metrics}>
        <Metric label="7 günlük gelir" value={formatPrice(dashboard.metrics.sevenDayRevenue)} />
        <Metric label="30 günlük gelir" value={formatPrice(dashboard.metrics.thirtyDayRevenue)} />
        <Metric label="Teklif dönüşümü" value={percent(dashboard.metrics.conversionRate)} />
        <Metric label="Ort. satış süresi" value={`${decimal(dashboard.metrics.averageSaleDays)} gün`} />
        <Metric label="Ort. yanıt" value={`${decimal(dashboard.metrics.averageResponseHours)} sa`} />
        <Metric label="Ekspertiz paylaşımı" value={percent(dashboard.metrics.inspectionShareRate)} />
        <Metric label="Toplam görüntülenme" value={`${dashboard.metrics.totalViews}`} />
        <Metric label="Toplam favori" value={`${dashboard.metrics.totalFavorites}`} />
      </View>

      <SectionTitle title="Alım talebi eşleşmeleri" subtitle={`${dashboard.matches.reduce((sum, match) => sum + match.candidateCount, 0)} potansiyel araç`} />
      {dashboard.matches.length ? dashboard.matches.map((match) => <View key={match.requestId} style={styles.matchCard}><View style={styles.row}><Text style={styles.cardTitle}>{match.label}</Text><Text style={styles.countBadge}>{match.candidateCount} eşleşme</Text></View><Text style={styles.muted}>Bütçe: {formatPrice(match.maxPrice)}</Text>{match.candidates.map((candidate) => <View key={candidate.vehicleGameId} style={styles.candidate}><Pressable onPress={() => router.push(`/vehicle/${candidate.vehicleGameId}`)} style={{ flex: 1 }}><Text style={styles.candidateTitle}>{candidate.title}</Text><Text style={styles.muted}>{candidate.ownerName} · {formatPrice(candidate.marketValue)}</Text></Pressable><Pressable disabled={busy} onPress={() => invite(match.requestId, candidate.vehicleGameId, candidate.marketValue, match.maxPrice)} style={styles.inviteButton}><Text style={styles.inviteText}>TEKLİF GÖNDER</Text></Pressable></View>)}</View>) : <Empty text="Aktif alım talebi oluşturduğunuzda uygun araçlar burada eşleştirilir." />}

      <SectionTitle title="Takipçi duyurusu" subtitle={`${dashboard.metrics.followerCount} takipçi · 12 saatte en fazla 2`} />
      {dashboard.gallery.announcement ? <Text style={styles.currentAnnouncement}>Son duyuru: {dashboard.gallery.announcement}</Text> : null}
      <TextInput accessibilityLabel="Galeri takipçi duyurusu" value={announcement} onChangeText={setAnnouncement} maxLength={160} multiline placeholder="Yeni koleksiyon, fiyat düşüşü veya galeri etkinliği…" placeholderTextColor={colors.subtle} style={styles.announcementInput} />
      <Pressable disabled={busy || announcement.trim().length < 5} onPress={publish} style={[styles.primaryButton, (busy || announcement.trim().length < 5) && styles.disabled]}><Text style={styles.primaryButtonText}>Takipçilere Duyur</Text></Pressable>

      <SectionTitle title="Marka uzmanlığı" subtitle="3 satışta uzmanlık rozeti" />
      <View style={styles.badges}>{dashboard.gallery.specialties.length ? dashboard.gallery.specialties.map((item) => <View key={item.brand} style={[styles.specialty, item.unlocked && styles.specialtyUnlocked]}><Text style={styles.specialtyBrand}>{item.brand}</Text><Text style={styles.specialtyMeta}>{item.sales} satış · {item.unlocked ? 'UZMAN' : `${Math.max(0, 3 - item.sales)} kaldı`}</Text></View>) : <Empty text="Satışlar tamamlandıkça marka uzmanlıkları burada açılır." />}</View>
      <View style={styles.milestones}>{dashboard.gallery.milestones.map((milestone) => <View key={milestone.target} style={[styles.milestone, milestone.unlocked && styles.milestoneUnlocked]}><Text style={styles.milestoneValue}>{milestone.target}</Text><Text style={styles.specialtyMeta}>{milestone.unlocked ? 'SATIŞ ROZETİ' : 'satış hedefi'}</Text></View>)}</View>

      <SectionTitle title="Son satışlar" subtitle={`Son işlemlerden komisyon ${formatPrice(dashboard.metrics.recentCommission)}`} />
      {dashboard.recentSales.length ? dashboard.recentSales.map((sale) => <View key={sale.id} style={styles.sale}><View><Text style={styles.cardTitle}>{sale.title}</Text><Text style={styles.muted}>{new Date(sale.completedAt).toLocaleDateString(runtimeLocaleTag())}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.listingPrice}>{formatPrice(sale.price)}</Text>{sale.commission ? <Text style={styles.commission}>+{formatPrice(sale.commission)} komisyon</Text> : null}</View></View>) : <Empty text="Tamamlanan satışlar burada görünür." />}
      {message ? <Text style={styles.feedback}>{message}</Text> : null}
    </ScrollView>
  </View>;
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) { return <View style={styles.sectionTitleWrap}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionSubtitle}>{subtitle}</Text></View>; }
function Metric({ label, value }: { label: string; value: string }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }
function Quick({ label, value, onPress }: { label: string; value: string; onPress: () => void }) { return <Pressable onPress={onPress} style={styles.quick}><Text style={styles.quickValue}>{value}</Text><Text style={styles.quickLabel}>{label}</Text></Pressable>; }
// Kapasite satırı: seviye/tier ile belirlenen kullanım/limit göstergesi (yalnızca bilgi).
function CapacityRow({ label, cap, last }: { label: string; cap: { used: number; limit: number }; last?: boolean }) {
  const width = `${Math.min(100, Math.round((cap.used / Math.max(1, cap.limit)) * 100))}%` as `${number}%`;
  return (
    <View style={[styles.capRow, last && styles.capRowLast]}>
      <View style={styles.capRowInfo}>
        <View style={styles.row}><Text style={styles.capacityLabel}>{label}</Text><Text style={styles.capacityValue}>{cap.used}/{cap.limit}</Text></View>
        <View style={styles.capacityTrack}><View style={[styles.capacityFill, { width }]} /></View>
      </View>
    </View>
  );
}
function Empty({ text }: { text: string }) { return <View style={styles.empty}><Text style={styles.muted}>{text}</Text></View>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md }, hero: { padding: spacing.xl, backgroundColor: colors.brandBlue }, heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, eyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, heroTitle: { color: colors.surface, fontSize: 20, fontWeight: '900', marginTop: 4 }, verified: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, backgroundColor: colors.successSoft }, verifiedText: { color: colors.success, fontSize: 7, fontWeight: '900' }, trustRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xl }, trustValue: { color: colors.primary, fontSize: 34, fontWeight: '900' }, trustCopy: { flex: 1, marginLeft: spacing.md }, trustTitle: { color: colors.surface, fontSize: 10, fontWeight: '800' }, progress: { height: 5, marginTop: 6, backgroundColor: '#305C70' }, progressFill: { height: '100%', backgroundColor: colors.primary }, heroHint: { color: '#D7E3E9', fontSize: 8, lineHeight: 13, marginTop: spacing.md },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md, gap: spacing.sm }, quick: { width: '48%', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, quickValue: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, quickLabel: { color: colors.muted, fontSize: 8, marginTop: 3 }, sectionTitleWrap: { flex: 1, marginTop: spacing.xl, marginBottom: spacing.sm }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, sectionSubtitle: { color: colors.muted, fontSize: 8, marginTop: 3 }, sectionRow: { flexDirection: 'row', alignItems: 'flex-end' }, selectAll: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', marginBottom: spacing.sm },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, marginBottom: spacing.sm, paddingHorizontal: spacing.md, height: 44, borderRadius: 0, borderWidth: 1, borderColor: colors.border }, searchInput: { flex: 1, marginLeft: spacing.sm, fontSize: 12, color: colors.ink },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.border }, metric: { width: '50%', padding: spacing.md, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, metricValue: { color: colors.ink, fontSize: 13, fontWeight: '900' }, metricLabel: { color: colors.muted, fontSize: 8, marginTop: 4 }, capacity: { padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, capacityLabel: { color: colors.ink, fontSize: 9, fontWeight: '800' }, capacityValue: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, capacityTrack: { height: 5, marginTop: spacing.sm, backgroundColor: '#E4E8EA' }, capacityFill: { height: '100%', backgroundColor: colors.brandBlue },
  capCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  capRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  capRowLast: { borderBottomWidth: 0 },
  capRowInfo: { flex: 1 },
  badges: { gap: spacing.sm }, specialty: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, specialtyUnlocked: { borderColor: '#D8B94D', backgroundColor: '#FFF9E2' }, specialtyBrand: { color: colors.ink, fontSize: 11, fontWeight: '900' }, specialtyMeta: { color: colors.muted, fontSize: 8, marginTop: 3 }, currentAnnouncement: { color: colors.info, fontSize: 9, lineHeight: 14, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, announcementInput: { minHeight: 82, padding: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 10, textAlignVertical: 'top' }, primaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.xl, backgroundColor: colors.brandBlue }, primaryButtonText: { color: colors.surface, fontSize: 10, fontWeight: '900' }, disabled: { opacity: 0.4 },
  milestones: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }, milestone: { flex: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, milestoneUnlocked: { borderColor: '#D8B94D', backgroundColor: '#FFF9E2' }, milestoneValue: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  matchCard: { padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, cardTitle: { color: colors.ink, fontSize: 10, fontWeight: '900' }, countBadge: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' }, candidate: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }, candidateTitle: { color: colors.ink, fontSize: 9, fontWeight: '800' }, candidatePrice: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, inviteButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue }, inviteText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, muted: { color: colors.muted, fontSize: 8, marginTop: 3 }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, empty: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  listing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 62, padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, listingSelected: { borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' }, checkbox: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.subtle }, checkboxSelected: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, check: { color: colors.surface, fontSize: 11, fontWeight: '900' }, listingPrice: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, bulkActions: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, backgroundColor: colors.ink }, bulkButton: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#527083' }, bulkText: { color: colors.surface, fontSize: 8, fontWeight: '900' }, sale: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, commission: { color: colors.success, fontSize: 7, fontWeight: '800', marginTop: 3 }, feedback: { color: colors.info, fontSize: 9, fontWeight: '800', textAlign: 'center', marginTop: spacing.lg },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  filterChipText: { fontSize: 13, color: colors.subtle },
  filterChipTextActive: { color: '#fff', fontWeight: '500' },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, marginVertical: spacing.lg, marginHorizontal: spacing.lg },
  pageButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  pageButtonDisabled: { opacity: 0.5 },
  pageButtonText: { color: colors.brandBlue, fontSize: 14, fontWeight: '600' },
  pageText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
});
