import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleArtwork } from '@/components/ui/VehicleArtwork';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { levelProgressPercent } from '@/data/levels';
import { useIncomingRentalCount, useMyClassifiedListings, useMyListings } from '@/hooks/api';
import { useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { useAuthActions } from '@convex-dev/auth/react';
import { classifiedSections } from '@/data/classifieds';

const achievementGoals = [
  { id: 'first-purchase', title: 'İlk Alışveriş', description: 'İlk aracını satın al.' },
  { id: 'first-sale', title: 'İlk Satış', description: 'İlk varlığını başarıyla sat.' },
  { id: 'ten-sales', title: 'Piyasa Isındı', description: '10 başarılı satış yap.' },
  { id: 'trusted-seller', title: 'Güvenilir Satıcı', description: 'Değerlendirmelerle 4.5 itibara ulaş.' },
];

export default function ProfileScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const { signOut } = useAuthActions();
  const vehicles = useAllVehicles();
  const successRate = player.stats.saleCount
    ? Math.round((player.stats.successfulSaleCount / player.stats.saleCount) * 100)
    : 0;
  const levelProgress = levelProgressPercent(player.xp, player.level);
  const showcaseVehicles = player.showcaseVehicleIds
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const ownedVehicles = player.ownedVehicleIds
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);
  const portfolio = [
    { key: 'garage', label: 'Garaj', sub: 'araç', count: ownedVehicles.length, mono: 'VA' },
  ];
  const activeVehicleListings = useMyListings().length;
  const activeClassifiedListings = useMyClassifiedListings().filter((l: any) => l.section in classifiedSections).length;
  const pendingRentals = useIncomingRentalCount();
  const totalActiveListings = activeVehicleListings + activeClassifiedListings;

  const stats = [
    { value: player.stats.purchaseCount.toString(), label: 'Alış' },
    { value: player.stats.saleCount.toString(), label: 'Satış' },
    { value: `%${successRate}`, label: 'Başarı' },
    { value: player.reputation.rating.toFixed(1), label: 'İtibar' },
  ];

  return (
    <View style={styles.screen}>
      <MarketHeader title="Profil" compact />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.profileCard}>
          <View style={[styles.avatarFrame, player.profileFrame === 'silver' && styles.silverFrame, player.profileFrame === 'gold' && styles.goldFrame, player.profileFrame === 'platinum' && styles.platinumFrame, player.profileFrame === 'legend' && styles.legendFrame]}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{player.avatarInitials}</Text></View>
          </View>
          <View style={styles.profileCopy}>
            <Text style={styles.username}>{player.displayName}</Text>
            <Text style={styles.handle}>@{player.username} · {player.city}</Text>
            <View style={styles.rating}>
              <Text style={styles.star}>★</Text>
              <Text style={styles.ratingText}>{player.reputation.rating.toFixed(1)}</Text>
              <Text style={styles.ratingCount}> · {player.reputation.reviewCount} değerlendirme</Text>
            </View>
          </View>
          <Pressable accessibilityLabel="Profili düzenle" style={styles.settings} onPress={() => router.push('/profile/edit')}>
            <AppIcon name="settings" size={19} color={colors.brandBlue} />
          </Pressable>
        </View>

        <View style={styles.socialRow}>
          <SocialItem value={player.followerCount.toString()} label="Takipçi" />
          <SocialItem value={player.followingPlayerIds.length.toString()} label="Takip" />
          <SocialItem value={player.achievements.length.toString()} label="Başarım" />
        </View>

        <Pressable accessibilityLabel="Seviye ve XP detaylarını aç" onPress={() => router.push('/profile/level')} style={styles.levelCard}>
          <View style={styles.levelRow}>
            <Text style={styles.levelTitle}>Seviye {player.level} · {player.levelTitle}</Text>
            <Text style={styles.xp}>{player.xp.toLocaleString('tr-TR')} / {player.nextLevelXp.toLocaleString('tr-TR')} XP</Text>
          </View>
          <View style={styles.progress}><View style={[styles.progressFill, { width: `${levelProgress}%` }]} /></View>
          <View style={styles.levelFooter}><Text style={styles.levelFooterText}>XP geçmişi ve çerçeveler</Text><AppIcon name="right" size={14} color="#C8DCE7" /></View>
        </Pressable>

        <View style={styles.stats}>
          {stats.map((stat, index) => (
            <View key={stat.label} style={[styles.stat, index === stats.length - 1 && styles.lastStat]}>
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Varlıklarım</Text>
          <Pressable accessibilityLabel="Envanteri aç" onPress={() => router.push('/inventory')}><Text style={styles.sectionAction}>Envanteri aç</Text></Pressable>
        </View>
        <View style={styles.portfolio}>
          {portfolio.map((p) => (
            <Pressable key={p.key} accessibilityLabel={`${p.label} envanteri`} onPress={() => router.push('/inventory')} style={styles.portfolioTile}>
              <View style={styles.portfolioMark}><Text style={styles.portfolioMarkText}>{p.mono}</Text></View>
              <Text style={styles.portfolioCount}>{p.count}</Text>
              <Text style={styles.portfolioLabel}>{p.label}</Text>
              <Text style={styles.portfolioSub}>{p.sub}</Text>
            </Pressable>
          ))}
        </View>


        <View style={styles.financeGrid}>
          <FinanceItem label="Toplam işlem hacmi" value={formatPrice(player.stats.totalTradeVolume)} />
          <FinanceItem label="Toplam kâr" value={formatPrice(player.stats.totalProfit)} positive />
        </View>

        <Pressable accessibilityLabel="İlanlarımı aç" onPress={() => router.push('/my-listings')} style={styles.reputationLink}><View style={styles.reputationIcon}><AppIcon name="document" size={18} color={colors.brandBlue} /></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>İlanlarım · {totalActiveListings} aktif</Text><Text style={styles.reputationText}>Vasıta ve kiralık araç · fiyat yönet, öne çıkar, kaldır</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        <Pressable accessibilityLabel="Kiralama taleplerini aç" onPress={() => router.push('/bookings')} style={styles.reputationLink}><View style={styles.reputationIcon}><AppIcon name="bell" size={18} color={colors.brandBlue} /></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Kiralama Talepleri</Text><Text style={styles.reputationText}>Gelen/gönderilen kiralama talepleri</Text></View>{pendingRentals > 0 ? <View style={styles.notifBadge}><Text style={styles.notifBadgeText}>{pendingRentals}</Text></View> : null}<AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        <Pressable accessibilityLabel="Galerileri keşfet" onPress={() => router.push('/galleries')} style={styles.reputationLink}><View style={styles.reputationIcon}><AppIcon name="rare" size={18} color={colors.brandBlue} /></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Galeriler</Text><Text style={styles.reputationText}>Galeri ara, oyuncuları takip et</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        <Pressable accessibilityLabel="İşlem değerlendirmelerini aç" onPress={() => router.push('/reviews')} style={styles.reputationLink}><View style={styles.reputationIcon}><Text style={styles.reputationStar}>★</Text></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>İşlem değerlendirmeleri</Text><Text style={styles.reputationText}>{player.reputation.rating.toFixed(1)} / 5 · {player.reputation.reviewCount} değerlendirme</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>

        <Pressable accessibilityLabel={player.gallery ? 'Galerimi aç' : 'Galeri kur'} onPress={() => router.push(player.gallery ? `/gallery/${player.id}` : '/gallery/manage')} style={styles.galleryLink}><View style={styles.galleryIcon}><Text style={styles.galleryMonogram}>SS</Text></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>{player.gallery?.name ?? 'Kendi galerini kur'}</Text><Text style={styles.reputationText}>{player.gallery ? `${player.gallery.slug} · Galeri profilin aktif` : player.level >= 8 ? 'Galeri adı, vitrin ve sosyal kimlik oluştur' : 'Seviye 8’de açılır'}</Text></View><AppIcon name={player.level >= 8 ? 'right' : 'lock'} size={15} color={colors.subtle} /></Pressable>
        {player.gallery ? (
          <Pressable accessibilityLabel="Galeri kontrol merkezini aç" onPress={() => router.push('/gallery/dashboard')} style={styles.reputationLink}><View style={styles.reputationIcon}><AppIcon name="document" size={18} color={colors.brandBlue} /></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Galeri Kontrol Merkezi</Text><Text style={styles.reputationText}>Analiz · toplu ilan · fırsat ve duyurular</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        ) : null}
        <Pressable accessibilityLabel="Galeri alım taleplerini aç" onPress={() => router.push('/buy-requests')} style={styles.reputationLink}><View style={styles.reputationIcon}><AppIcon name="rare" size={18} color={colors.brandBlue} /></View><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Galeri Alım Talepleri</Text><Text style={styles.reputationText}>Galerilere araç sat · aracını değerlendir</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        <Pressable accessibilityLabel="Haftalık garaj yarışmasını aç" onPress={() => router.push('/garage-contest')} style={styles.contestLink}><Text style={styles.contestCrown}>♛</Text><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Haftanın En Güzel Garajı</Text><Text style={styles.reputationText}>Vitrininle katıl · Haftada bir oy kullan</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>
        <Pressable accessibilityLabel="Paylaşım stüdyosunu aç" onPress={() => router.push('/share-studio')} style={styles.contestLink}><AppIcon name="share" size={22} color={colors.brandBlue} /><View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Sosyal Paylaşım Stüdyosu</Text><Text style={styles.reputationText}>Aracınla 1080 × 1350 paylaşım görseli oluştur</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>


        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Araç vitrinim</Text>
          <Pressable accessibilityLabel="Araç vitrinini düzenle" onPress={() => router.push('/profile/showcase')}><Text style={styles.sectionAction}>Düzenle · {showcaseVehicles.length}/{player.gallery?.benefits?.showcaseSlots ?? 3}</Text></Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.showcase}>
          {showcaseVehicles.map((vehicle) => (
            <View key={vehicle.id} style={styles.showcaseCar}>
              <View style={{ height: 94, width: '100%', alignItems: 'center', backgroundColor: '#E9EBEE' }}>
                <VehicleArtwork color={vehicle.color} category={vehicle.category} compact />
              </View>
              <View style={styles.carCopy}>
                <Text style={styles.carTitle}>{vehicle.brand} {vehicle.model}</Text>
                <Text style={styles.carMeta}>{vehicle.year} · {vehicle.trim}</Text>
              </View>
            </View>
          ))}
          {Array.from({ length: Math.min(3, Math.max(0, (player.gallery?.benefits?.showcaseSlots ?? 3) - showcaseVehicles.length)) }).map((_, index) => (
            <Pressable key={`empty-${index}`} style={styles.emptySlot} onPress={() => router.push('/profile/showcase')}>
              <AppIcon name="add" size={21} color={colors.subtle} />
              <Text style={styles.emptyText}>Araç ekle</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Başarımlar</Text><Text style={styles.sectionAction}>{player.achievements.length} açık</Text></View>
        <View style={styles.achievements}>
          {player.achievements.map((achievement, index) => (
            <View key={achievement.id} style={[styles.achievement, index > 0 && styles.achievementBorder]}>
              <View style={styles.achievementIcon}><AppIcon name="verified" size={18} color={colors.brandBlue} /></View>
              <View style={styles.achievementCopy}>
                <Text style={styles.achievementTitle}>{achievement.title}</Text>
                <Text style={styles.achievementText}>{achievement.description}</Text>
              </View>
            </View>
          ))}
          {player.achievements.length === 0 && achievementGoals.slice(0, 3).map((achievement, index) => (
            <View key={achievement.id} style={[styles.achievement, styles.achievementLocked, index > 0 && styles.achievementBorder]}>
              <View style={styles.achievementIcon}><AppIcon name="lock" size={17} color={colors.subtle} /></View>
              <View style={styles.achievementCopy}><Text style={styles.achievementTitle}>{achievement.title}</Text><Text style={styles.achievementText}>{achievement.description}</Text></View>
              <Text style={styles.lockedLabel}>KİLİTLİ</Text>
            </View>
          ))}
        </View>

        {player.role === 'admin' && (
          <Pressable accessibilityLabel="Piyasa verisi yükle" onPress={() => router.push('/admin/seed')} style={styles.contestLink}>
            <View style={styles.reputationIcon}><AppIcon name="shield" size={18} color={colors.brandBlue} /></View>
            <View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Piyasa verisi yükle (admin)</Text><Text style={styles.reputationText}>Başlangıç kataloğunu Convex'e aktar</Text></View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        )}
        {player.role === 'admin' && (
          <Pressable accessibilityLabel="Moderasyon panelini aç" onPress={() => router.push('/admin/moderation')} style={styles.contestLink}>
            <View style={styles.reputationIcon}><AppIcon name="shield" size={18} color={colors.danger} /></View>
            <View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Moderasyon (admin)</Text><Text style={styles.reputationText}>Şikâyetler · İlan kaldırma · Kategori bakışı</Text></View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        )}
        {player.role === 'admin' && (
          <Pressable accessibilityLabel="Açık artırma başlat" onPress={() => router.push('/admin/auction/new')} style={styles.contestLink}>
            <View style={styles.reputationIcon}><AppIcon name="shield" size={18} color={colors.brandBlue} /></View>
            <View style={styles.reputationCopy}><Text style={styles.reputationTitle}>Açık artırma başlat (admin)</Text><Text style={styles.reputationText}>Bir aracı canlı açık artırmaya çıkar</Text></View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        )}

        <Pressable accessibilityLabel="Çıkış yap" onPress={() => signOut()} style={styles.signOutButton}>
          <Text style={styles.signOutText}>Çıkış Yap</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function SocialItem({ value, label }: { value: string; label: string }) {
  return <View style={styles.socialItem}><Text style={styles.socialValue}>{value}</Text><Text style={styles.socialLabel}>{label}</Text></View>;
}

function FinanceItem({ label, value, positive = false }: { label: string; value: string; positive?: boolean }) {
  return <View style={styles.financeItem}><Text style={styles.financeLabel}>{label}</Text><Text style={[styles.financeValue, positive && styles.positive]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  signOutButton: { height: 48, marginTop: spacing.xl, borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  signOutText: { color: colors.danger, fontSize: 12, fontWeight: '800' },
  profileCard: { flexDirection: 'row', alignItems: 'center' },
  avatarFrame: { width: 64, height: 64, borderRadius: radius.sm, padding: 3, borderWidth: 1, borderColor: '#B9CFDB' },
  silverFrame: { borderColor: '#8799A3', backgroundColor: '#EEF2F4' },
  goldFrame: { borderColor: colors.primaryDark },
  platinumFrame: { borderColor: '#5C7B8D', backgroundColor: '#E7F0F4', borderWidth: 2 },
  legendFrame: { borderColor: '#7B4B9D', backgroundColor: '#F2EAF8', borderWidth: 2 },
  avatar: { flex: 1, borderRadius: radius.sm, backgroundColor: '#EDF4F7', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.brandBlue, fontSize: 16, fontWeight: '700' },
  profileCopy: { flex: 1, marginLeft: spacing.md },
  username: { color: colors.ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  handle: { color: colors.muted, fontSize: 10, marginTop: 3 },
  rating: { flexDirection: 'row', marginTop: 6 },
  star: { color: colors.primaryDark, fontSize: 11 },
  ratingText: { color: colors.text, fontSize: 11, fontWeight: '700', marginLeft: 3 },
  ratingCount: { color: colors.subtle, fontSize: 10 },
  settings: { width: 40, height: 40, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  socialRow: { flexDirection: 'row', marginTop: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  socialItem: { flex: 1, paddingVertical: spacing.md, alignItems: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  socialValue: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  socialLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },
  levelCard: { marginTop: spacing.md, padding: spacing.lg, borderRadius: radius.sm, backgroundColor: colors.brandBlue },
  levelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  levelTitle: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  xp: { color: '#C8DCE7', fontSize: 9 },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.brandBlueDark, marginTop: spacing.md, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  levelFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: spacing.sm },
  levelFooterText: { color: '#C8DCE7', fontSize: 8, marginRight: 4 },
  stats: { flexDirection: 'row', marginTop: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingVertical: spacing.lg },
  stat: { flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  lastStat: { borderRightWidth: 0 },
  statValue: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  statLabel: { color: colors.muted, fontSize: 9, marginTop: 3 },
  ownedEmpty: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, ownedEmptyText: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  portfolio: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  portfolioTile: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  portfolioMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  portfolioMarkText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  portfolioCount: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 6 },
  portfolioLabel: { color: colors.text, fontSize: 9, fontWeight: '800', marginTop: 2 },
  portfolioSub: { color: colors.subtle, fontSize: 7, marginTop: 1 },
  financeGrid: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  financeItem: { flex: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  financeLabel: { color: colors.muted, fontSize: 9 },
  financeValue: { color: colors.ink, fontSize: 12, fontWeight: '700', marginTop: 5 },
  positive: { color: colors.success },
  reputationLink: { minHeight: 64, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  notifBadge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger, marginRight: spacing.sm },
  notifBadgeText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  reputationIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  reputationStar: { color: '#C99D00', fontSize: 20 },
  reputationCopy: { flex: 1, marginLeft: spacing.md },
  reputationTitle: { color: colors.ink, fontSize: 10, fontWeight: '800' },
  reputationText: { color: colors.muted, fontSize: 8, marginTop: 4 },
  galleryLink: { minHeight: 68, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' },
  galleryIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, borderWidth: 2, borderColor: colors.primary },
  galleryMonogram: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  contestLink: { minHeight: 60, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  contestCrown: { width: 38, color: colors.primaryDark, fontSize: 24, textAlign: 'center' },
  promotionIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  promotionIconText: { color: colors.primaryDark, fontSize: 21, fontWeight: '900' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xxl, marginBottom: spacing.md },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  sectionAction: { color: colors.brandBlue, fontSize: 10, fontWeight: '600' },
  showcase: { gap: spacing.sm, paddingRight: spacing.lg },
  showcaseCar: { width: 132, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  carCopy: { padding: spacing.sm },
  carTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  carMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  emptySlot: { width: 132, minHeight: 141, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.subtle, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.muted, fontSize: 9, fontWeight: '600', marginTop: spacing.sm },
  achievements: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  achievement: { minHeight: 64, flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  achievementBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  achievementIcon: { width: 34, height: 34, borderWidth: 1, borderColor: '#D5E2E9', backgroundColor: '#F5F9FB', alignItems: 'center', justifyContent: 'center' },
  achievementCopy: { flex: 1, marginLeft: spacing.md },
  achievementTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  achievementText: { color: colors.muted, fontSize: 9, marginTop: 3 },
  achievementLocked: { opacity: 0.62 }, lockedLabel: { color: colors.subtle, fontSize: 7, fontWeight: '900' },
});
