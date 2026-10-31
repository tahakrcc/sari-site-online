import { GalleryBuildingUpgrades } from '@/components/gallery/GalleryBuildingUpgrades';
import { modularGalleryEnabled } from '@/shared/galleryBuildingRelease';
import { GalleryMatchPicker } from '@/components/gallery/GalleryMatchPicker';
import type { Id } from '@/convex/_generated/dataModel';
import { GalleryUpgradeModal } from '@/components/gallery/GalleryUpgradeModal';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { galleryUpgradeKinds, type GalleryUpgradeKind } from '@/shared/galleryUpgrades';
import { GALLERY_CREATION_MIN_LEVEL } from '@/shared/economyConfig';
import { usePlayerStore } from '@/store/player';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from "@/constants/theme";
import { formatPrice } from '@/data/mock';
import { useGalleryDashboard, useGalleryDashboardMutations } from '@/hooks/api';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { errorMessage } from '@/lib/errors';

const percent = (value: number) => `%${Math.round(value * 100)}`;
const decimal = (value: number) => new Intl.NumberFormat(runtimeLocaleTag(), { maximumFractionDigits: 1 }).format(value);

export default function GalleryDashboardScreen() {
  const router = useSafeRouter();
  const focused = useIsFocused();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const [upgradeKind, setUpgradeKind] = useState<GalleryUpgradeKind | null>(null);
  useEffect(() => {
    if (galleryUpgradeKinds.includes(focus as GalleryUpgradeKind)) setUpgradeKind(focus as GalleryUpgradeKind);
  }, [focus]);
  const level = usePlayerStore((state) => state.player.level);
  const dashboard = useGalleryDashboard(focused);
  const { publishAnnouncement, inviteVehicle } = useGalleryDashboardMutations();
  const [announcement, setAnnouncement] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [matchRequest, setMatchRequest] = useState<Id<'buyRequests'> | null>(null);

  if (dashboard === undefined) return <View style={styles.screen}><MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="loading" title="Galeri hazırlanıyor" description="Canlı performans ve envanter verileri getiriliyor." /></View></View>;
  if (dashboard === null) return <View style={styles.screen}><MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="empty" icon="lock" title="Önce galeri kurmalısın" description="Galeri kontrol merkezini açmak için galerini oluştur." actionLabel="Galeri Kur" onAction={() => router.push('/gallery/manage')} /></View></View>;

  const publish = async () => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const result = await publishAnnouncement({ message: announcement });
      setMessage(`Duyuru yayınlandı; ${result.notified} takipçiye bildirim gönderildi.`);
      setAnnouncement('');
    } catch (error) { setMessage(errorMessage(error, 'Duyuru yayınlanamadı. Lütfen tekrar dene.')); }
    finally { setBusy(false); }
  };
  const invite = async (requestId: string, vehicleGameId: string, marketValue: number, maxPrice: number) => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await inviteVehicle({ buyRequestId: requestId as any, vehicleGameId, price: Math.min(marketValue, maxPrice) });
      setMessage('Araç sahibine doğrudan alım teklifi gönderildi.');
    } catch (error) { setMessage(errorMessage(error, 'Alım teklifi gönderilemedi. Lütfen tekrar dene.')); }
    finally { setBusy(false); }
  };
  return <View style={styles.screen}>
    <MarketHeader title="Galeri Kontrol Merkezi" compact onBack={() => router.back()} />
    {upgradeKind && focused ? <GalleryUpgradeModal key={upgradeKind} kind={upgradeKind} onClose={() => setUpgradeKind(null)} /> : null}
    <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} showKeyboardToolbar>
      <View style={styles.hero}>
        <View style={styles.heroTop}><View><Text style={styles.eyebrow}>KADEME {dashboard.gallery.tier} GALERİ</Text><Text style={styles.heroTitle}>{dashboard.gallery.name}</Text></View>{dashboard.gallery.verified ? <View style={styles.verified}><AppIcon name="verified" size={14} color={colors.success} /><Text style={styles.verifiedText}>DOĞRULANMIŞ</Text></View> : null}</View>
        <View style={styles.trustRow}><Text style={styles.trustValue}>{dashboard.historyMetricsReady ? dashboard.gallery.trustScore : "—"}</Text><View style={styles.trustCopy}><Text style={styles.trustTitle}>Galeri güven puanı</Text><View style={styles.progress}><View style={[styles.progressFill, { width: `${dashboard.historyMetricsReady ? dashboard.gallery.trustScore : 0}%` }]} /></View></View></View>
        <Text style={styles.heroHint}>{dashboard.gallery.verified ? 'İlan doğruluğu, işlem geçmişi ve ekspertiz paylaşımı doğrulama eşiğini karşılıyor.' : '80 puan ve 5 başarılı satışta Doğrulanmış Galeri rozeti açılır.'}</Text>
      </View>

      {dashboard.gallery.progression?.nextTier ? <Text style={styles.currentAnnouncement}>Sıradaki kademe: {dashboard.gallery.progression.nextTier} · {dashboard.gallery.progression.earnedSales}/{dashboard.gallery.progression.nextTierSales} başarılı satış · Gerekli müşteri puanı: {dashboard.gallery.progression.nextTierRating}</Text> : null}
      <View style={styles.quickGrid}>
        <Quick label="Teklifler" value={dashboard.historyMetricsReady ? `${dashboard.metrics.pendingDeals}` : "—"} onPress={() => router.push('/gallery/deals')} />
        <Quick label="Alım talebi" value={`${dashboard.metrics.activeBuyRequests}`} onPress={() => router.push('/buy-request/new')} />
        <Quick label="Vitrin" value={`${dashboard.capacity.showcase.used}/${dashboard.capacity.showcase.limit}`} onPress={() => router.push('/profile/showcase')} />
        {level >= GALLERY_CREATION_MIN_LEVEL ? <Quick label="Yarışma" value="♛" onPress={() => router.push('/garage-contest')} /> : null}
        <Quick label="Ayarlar" value={`T${dashboard.gallery.tier}`} onPress={() => router.push('/gallery/manage')} />
      </View>

      {modularGalleryEnabled && focused ? <GalleryBuildingUpgrades onOpenAnnex={() => router.push({ pathname: '/gallery/manage', params: { tab: 'store' } })} onToggleAnnex={() => router.push({ pathname: '/gallery/manage', params: { tab: 'store' } })} onPreviewBuilding={() => router.push({ pathname: '/gallery/manage', params: { tab: 'store' } })} onSelectVehicle={() => router.push({ pathname: "/profile/showcase", params: { destination: "garage" } })} /> : null}
      <SectionTitle title="Kapasite ve avantajlar" subtitle={`Azami komisyon %${Math.round(dashboard.capacity.maxCommissionRate * 100)}`} />
      <View style={styles.capCard}>
        <CapacityRow label="Depodaki araçlar" cap={dashboard.capacity.inventory} onIncrease={() => setUpgradeKind('inventory')} />
        <CapacityRow label="Aktif ilanlar" cap={dashboard.capacity.listings} onIncrease={() => setUpgradeKind('listings')} />
        <CapacityRow label="Aktif konsinye" cap={dashboard.capacity.consignment} onIncrease={() => setUpgradeKind('consignment')} />
        <CapacityRow label="Vitrin araçları" cap={dashboard.capacity.showcase} last />
      </View>

      <SectionTitle title="Performans" subtitle={dashboard.historyMetricsReady ? "Gelir: bugün dahil son 7/30 UTC günü · Ortalamalar: tüm geçmiş" : "Geçmiş istatistikleri hazırlanıyor"} />
      <View style={styles.metrics}>
        <Metric label="7 günlük gelir" value={dashboard.historyMetricsReady ? formatPrice(dashboard.metrics.sevenDayRevenue) : "—"} />
        <Metric label="30 günlük gelir" value={dashboard.historyMetricsReady ? formatPrice(dashboard.metrics.thirtyDayRevenue) : "—"} />
        <Metric label="Teklif dönüşümü" value={dashboard.historyMetricsReady ? percent(dashboard.metrics.conversionRate) : "—"} />
        <Metric label="Ort. satış süresi" value={dashboard.historyMetricsReady ? `${decimal(dashboard.metrics.averageSaleDays)} gün` : "—"} />
        <Metric label="Ort. yanıt" value={dashboard.historyMetricsReady ? `${decimal(dashboard.metrics.averageResponseHours)} sa` : "—"} />
        <Metric label="Ekspertiz paylaşımı" value={percent(dashboard.metrics.inspectionShareRate)} />
        <Metric label="Toplam görüntülenme" value={`${dashboard.metrics.totalViews}`} />
        <Metric label="Toplam favori" value={`${dashboard.metrics.totalFavorites}`} />
      </View>

      <SectionTitle title="Alım talebi eşleşmeleri" subtitle="Bütçene uygun araçları talep bazında bul" />
      {dashboard.matches.length ? dashboard.matches.map(match => <View key={match.requestId} style={styles.matchCard}>
        <Text style={styles.cardTitle}>{match.label}</Text><Text style={styles.muted}>Bütçe: {formatPrice(match.maxPrice)}</Text>
        <Pressable accessibilityRole="button" onPress={() => setMatchRequest(match.requestId)} style={styles.inviteButton}><Text style={styles.inviteText}>EŞLEŞEN ARAÇLARI GÖR</Text></Pressable>
      </View>) : <Empty text="Aktif alım talebi oluşturduğunuzda uygun araçlar burada eşleştirilir." />}
      {focused && matchRequest ? <GalleryMatchPicker requestId={matchRequest} busy={busy} onClose={() => setMatchRequest(null)} onInvite={(vehicleId, value) => invite(matchRequest, vehicleId, value, dashboard.matches.find(m => m.requestId === matchRequest)?.maxPrice ?? 0)} /> : null}


      <SectionTitle title="Takipçi duyurusu" subtitle={`${dashboard.metrics.followerCount} takipçi · 12 saatte en fazla 2`} />
      {dashboard.gallery.announcement ? <Text style={styles.currentAnnouncement}>Son duyuru: {dashboard.gallery.announcement}</Text> : null}
      <TextInput accessibilityLabel="Galeri takipçi duyurusu" value={announcement} onChangeText={setAnnouncement} maxLength={160} multiline placeholder="Yeni koleksiyon, fiyat düşüşü veya galeri etkinliği…" placeholderTextColor={colors.subtle} style={styles.announcementInput} />
      <Pressable disabled={busy || announcement.trim().length < 5} onPress={publish} style={[styles.primaryButton, (busy || announcement.trim().length < 5) && styles.disabled]}><Text style={styles.primaryButtonText}>Takipçilere Duyur</Text></Pressable>

      <SectionTitle title="Marka uzmanlığı" subtitle="3 satışta uzmanlık rozeti" />
      <View style={styles.badges}>{dashboard.gallery.specialties.length ? dashboard.gallery.specialties.map((item) => <View key={item.brand} style={[styles.specialty, item.unlocked && styles.specialtyUnlocked]}><Text style={styles.specialtyBrand}>{item.brand}</Text><Text style={styles.specialtyMeta}>{item.sales} satış · {item.unlocked ? 'UZMAN' : `${Math.max(0, 3 - item.sales)} kaldı`}</Text></View>) : <Empty text={dashboard.historyMetricsReady ? "Satışlar tamamlandıkça marka uzmanlıkları burada açılır." : "Geçmiş istatistikleri hazırlanıyor."} />}</View>
      <View style={styles.milestones}>{dashboard.gallery.milestones.map((milestone) => <View key={milestone.target} style={[styles.milestone, milestone.unlocked && styles.milestoneUnlocked]}><Text style={styles.milestoneValue}>{milestone.target}</Text><Text style={styles.specialtyMeta}>{milestone.unlocked ? 'SATIŞ ROZETİ' : 'satış hedefi'}</Text></View>)}</View>

      <SectionTitle title="Son satışlar" subtitle={dashboard.historyMetricsReady ? `30 günlük komisyon ${formatPrice(dashboard.metrics.recentCommission)}` : "Geçmiş istatistikleri hazırlanıyor"} />
      {dashboard.recentSales.length ? dashboard.recentSales.map((sale) => <View key={sale.id} style={styles.sale}><View><Text style={styles.cardTitle}>{sale.title}</Text><Text style={styles.muted}>{new Date(sale.completedAt).toLocaleDateString(runtimeLocaleTag())}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.listingPrice}>{formatPrice(sale.price)}</Text>{sale.commission ? <Text style={styles.commission}>+{formatPrice(sale.commission)} komisyon</Text> : null}</View></View>) : <Empty text="Tamamlanan satışlar burada görünür." />}
      {message ? <Text style={styles.feedback}>{message}</Text> : null}
    </KeyboardSafeForm>
  </View>;
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) { return <View style={styles.sectionTitleWrap}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionSubtitle}>{subtitle}</Text></View>; }
function Metric({ label, value }: { label: string; value: string }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }
function Quick({ label, value, onPress }: { label: string; value: string; onPress: () => void }) { return <Pressable onPress={onPress} style={styles.quick}><Text style={styles.quickValue}>{value}</Text><Text style={styles.quickLabel}>{label}</Text></Pressable>; }
// Kapasite satırı: seviye/tier ile belirlenen kullanım/limit göstergesi (yalnızca bilgi).
function CapacityRow({ label, cap, last, onIncrease }: { label: string; cap: { used: number; limit: number }; last?: boolean; onIncrease?: () => void }) {
  const width = `${Math.min(100, Math.round((cap.used / Math.max(1, cap.limit)) * 100))}%` as `${number}%`;
  return (
    <View style={[styles.capRow, last && styles.capRowLast]}>
      <View style={styles.capRowInfo}>
        <View style={styles.row}><Text style={styles.capacityLabel}>{label}</Text><View style={styles.capacityActions}><Text style={styles.capacityValue}>{cap.used}/{cap.limit}</Text>{onIncrease ? <Pressable accessibilityRole="button" accessibilityLabel={label + ' kapasitesini artır'} onPress={onIncrease} style={styles.increaseButton}><Text style={styles.increaseText}>+ Artır</Text></Pressable> : null}</View></View>
        <View style={styles.capacityTrack}><View style={[styles.capacityFill, { width }]} /></View>
      </View>
    </View>
  );
}
function Empty({ text }: { text: string }) { return <View style={styles.empty}><Text style={styles.muted}>{text}</Text></View>; }

const styles = StyleSheet.create({
  capacityActions: { flexDirection: 'row', alignItems: 'center', gap: 10 }, increaseButton: { minHeight: 44, minWidth: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF4F8', borderRadius: 6 }, increaseText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md }, hero: { padding: spacing.xl, backgroundColor: colors.brandBlue }, heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, eyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, heroTitle: { color: colors.surface, fontSize: 20, fontWeight: '900', marginTop: 4 }, verified: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, backgroundColor: colors.successSoft }, verifiedText: { color: colors.success, fontSize: 7, fontWeight: '900' }, trustRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xl }, trustValue: { color: colors.primary, fontSize: 34, fontWeight: '900' }, trustCopy: { flex: 1, marginLeft: spacing.md }, trustTitle: { color: colors.surface, fontSize: 10, fontWeight: '800' }, progress: { height: 5, marginTop: 6, backgroundColor: '#305C70' }, progressFill: { height: '100%', backgroundColor: colors.primary }, heroHint: { color: '#D7E3E9', fontSize: 8, lineHeight: 13, marginTop: spacing.md },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md, gap: spacing.sm }, quick: { width: '48%', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, quickValue: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, quickLabel: { color: colors.muted, fontSize: 8, marginTop: 3 }, sectionTitleWrap: { flex: 1, marginTop: spacing.xl, marginBottom: spacing.sm }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, sectionSubtitle: { color: colors.muted, fontSize: 8, marginTop: 3 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.border }, metric: { width: '50%', padding: spacing.md, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, metricValue: { color: colors.ink, fontSize: 13, fontWeight: '900' }, metricLabel: { color: colors.muted, fontSize: 8, marginTop: 4 }, capacity: { padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, capacityLabel: { color: colors.ink, fontSize: 9, fontWeight: '800' }, capacityValue: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, capacityTrack: { height: 5, marginTop: spacing.sm, backgroundColor: '#E4E8EA' }, capacityFill: { height: '100%', backgroundColor: colors.brandBlue },
  capCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  capRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  capRowLast: { borderBottomWidth: 0 },
  capRowInfo: { flex: 1 },
  badges: { gap: spacing.sm }, specialty: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, specialtyUnlocked: { borderColor: '#D8B94D', backgroundColor: '#FFF9E2' }, specialtyBrand: { color: colors.ink, fontSize: 11, fontWeight: '900' }, specialtyMeta: { color: colors.muted, fontSize: 8, marginTop: 3 }, currentAnnouncement: { color: colors.info, fontSize: 9, lineHeight: 14, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, announcementInput: { minHeight: 82, padding: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 10, textAlignVertical: 'top' }, primaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.xl, backgroundColor: colors.brandBlue }, primaryButtonText: { color: colors.surface, fontSize: 10, fontWeight: '900' }, disabled: { opacity: 0.4 },
  milestones: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }, milestone: { flex: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, milestoneUnlocked: { borderColor: '#D8B94D', backgroundColor: '#FFF9E2' }, milestoneValue: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  matchCard: { padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, cardTitle: { color: colors.ink, fontSize: 10, fontWeight: '900' }, countBadge: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' }, candidate: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }, candidateTitle: { color: colors.ink, fontSize: 9, fontWeight: '800' }, candidatePrice: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, inviteButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue }, inviteText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, muted: { color: colors.muted, fontSize: 8, marginTop: 3 }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, empty: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  listingPrice: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, sale: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, commission: { color: colors.success, fontSize: 7, fontWeight: '800', marginTop: 3 }, feedback: { color: colors.info, fontSize: 9, fontWeight: '800', textAlign: 'center', marginTop: spacing.lg },
});
