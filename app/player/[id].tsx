import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { ListingCard } from '@/components/ui/ListingCard';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { ContentReportButton } from '@/components/ui/ReportDialog';
import { colors, radius, spacing } from '@/constants/theme';
import { reviewTagLabel } from '@/data/reputation';
import { usePlayerReviews, usePublicProfile, useToggleBlockMutation, useToggleFollowMutation } from '@/hooks/api';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

export default function PublicPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const profile = usePublicProfile(id);
  const profileReviews = usePlayerReviews(id);
  const toggleFollowPlayer = useToggleFollowMutation();
  const toggleBlockPlayer = useToggleBlockMutation();
  const listings = useAllListings().filter((listing) => listing.sellerId === id);
  const vehicles = useAllVehicles();
  const isFollowing = profile?.isFollowing ?? false;
  const showcaseVehicles = profile?.showcaseVehicleIds
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id) ?? [];

  if (!profile) {
    return <View style={styles.screen}><MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} /><View style={styles.missing}><AppIcon name="shield" size={30} color={colors.subtle} /><Text style={styles.missingTitle}>Satıcı profili bulunamadı.</Text></View></View>;
  }

  const successRate = profile.saleCount > 0 ? Math.round((profile.successfulSaleCount / profile.saleCount) * 100) : 0;
  const reviewCount = profile.reviewCount;
  const rating = profile.rating;

  if (!profile.isSelf && (profile.isBlocked || profile.blockedByProfile)) {
    return <View style={styles.screen}>
      <MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} />
      <View style={styles.blockedState}>
        <AppIcon name="shield" size={36} color={colors.subtle} />
        <Text style={styles.blockedTitle}>Bu profil gizlendi.</Text>
        <Text style={styles.blockedText}>{profile.isBlocked ? 'Engeli kaldırana kadar profil, ilanlar, galeri ve değerlendirmeler gösterilmez.' : 'Bu oyuncu sizi engellediği için profili ve içerikleri gösterilemiyor.'}</Text>
        {profile.isBlocked ? <Pressable onPress={() => toggleBlockPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Engel kaldırılamadı', error instanceof Error ? error.message : 'İşlem tamamlanamadı.'))} style={styles.unblockButton}><Text style={styles.unblockButtonText}>Engeli Kaldır</Text></Pressable> : null}
        <ContentReportButton targetType="profile" targetPlayerId={profile.id} style={styles.reportButton} textStyle={styles.reportButtonText} />
      </View>
    </View>;
  }

  return (
    <View style={styles.screen}>
      <MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.profileCard}>
          <PlayerAvatar style={profile.avatarStyle} frame={profile.profileFrame} size={68} />
          <View style={styles.identity}>
            <View style={styles.nameRow}><Text style={styles.name}>{profile.displayName}</Text><AppIcon name="verified" size={16} color={colors.brandBlue} /></View>
            <Text style={styles.username}>@{profile.username} · {profile.city}</Text>
            <View style={styles.levelRow}><Text style={styles.level}>SEVİYE {profile.level}</Text><Text style={styles.levelTitle}>{profile.levelTitle}</Text></View>
          </View>
          {!profile.isSelf ? <Pressable accessibilityLabel={isFollowing ? 'Takipten çık' : 'Takip et'} onPress={() => toggleFollowPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Takip işlemi başarısız', error instanceof Error ? error.message : 'İşlem tamamlanamadı.'))} style={[styles.followButton, isFollowing && styles.followingButton]}>
            <AppIcon name={isFollowing ? 'verified' : 'add'} size={14} color={isFollowing ? colors.brandBlue : colors.surface} />
            <Text style={[styles.followText, isFollowing && styles.followingText]}>{isFollowing ? 'Takipte' : 'Takip Et'}</Text>
          </Pressable> : null}
        </View>

        <View style={styles.stats}>
          <Stat value={rating.toFixed(1)} label="yıldız" />
          <Stat value={`${reviewCount}`} label="değerlendirme" />
          <Stat value={`${profile.saleCount}`} label="toplam satış" />
          <Stat value={`${profile.successfulSaleCount}`} label={`başarılı · %${successRate}`} />
        </View>

        <View style={styles.connections}>
          <Pressable accessibilityLabel="Takipçileri gör" onPress={() => router.push(`/player-connections/${profile.id}?tab=followers`)} style={styles.connectionButton}>
            <Text style={styles.connectionValue}>{profile.followerCount}</Text>
            <Text style={styles.connectionLabel}>Takipçi</Text>
          </Pressable>
          <Pressable accessibilityLabel="Takip edilenleri gör" onPress={() => router.push(`/player-connections/${profile.id}?tab=following`)} style={styles.connectionButton}>
            <Text style={styles.connectionValue}>{profile.followingCount}</Text>
            <Text style={styles.connectionLabel}>Takip</Text>
          </Pressable>
        </View>

        <View style={styles.assurance}>
          <AppIcon name="verified" size={19} color={colors.success} />
          <View style={styles.assuranceCopy}><Text style={styles.assuranceTitle}>Doğrulanmış pazar profili</Text><Text style={styles.assuranceText}>{rating.toFixed(1)} / 5 yıldız · {reviewCount} oyuncu değerlendirmesi · {profile.followerCount + (isFollowing ? 1 : 0)} takipçi</Text></View>
        </View>
        {!profile.isSelf ? <><Pressable accessibilityLabel="Oyuncuyu engelle" onPress={() => Alert.alert('Oyuncuyu engelle', 'Takipleşme kaldırılır ve bu oyuncunun içerikleri gizlenir.', [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Engelle', style: 'destructive', onPress: () => toggleBlockPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Oyuncu engellenemedi', error instanceof Error ? error.message : 'İşlem tamamlanamadı.')) }])} style={styles.blockButton}><AppIcon name="warning" size={15} color={colors.danger} /><Text style={styles.blockText}>Oyuncuyu Engelle</Text></Pressable><ContentReportButton targetType="profile" targetPlayerId={profile.id} style={styles.reportButton} textStyle={styles.reportButtonText} /></> : null}
        {profile.gallery ? <Pressable accessibilityLabel={`${profile.gallery.name} galeri profilini aç`} onPress={() => router.push(`/gallery/${profile.id}`)} style={styles.galleryLink}><View style={styles.galleryLogo}><Text style={styles.galleryLogoText}>{profile.gallery.logoText ?? 'SS'}</Text></View><View style={styles.galleryCopy}><Text style={styles.galleryTitle}>{profile.gallery.name}</Text><Text style={styles.galleryText}>Galeri profili, vitrin ve aktif ilanlar</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable> : null}

        {profileReviews.length > 0 && <><SectionHeader title="Son Değerlendirmeler" count={profileReviews.length} />{profileReviews.slice(0, 3).map((review) => <View key={review.id} style={styles.reviewCard}><View style={styles.reviewTop}><Text style={styles.reviewName}>{review.reviewerName}</Text><Text style={styles.reviewStars}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text></View><View style={styles.reviewTags}>{review.tagIds.map((tagId) => <Text key={tagId} style={styles.reviewTag}>{reviewTagLabel(tagId as any)}</Text>)}</View></View>)}</>}

        <SectionHeader title="Vitrin Garajı" count={showcaseVehicles.length} />
        {showcaseVehicles.map((vehicle) => vehicle && (
          <Pressable key={vehicle.id} onPress={() => router.push(`/vehicle/${vehicle.id}`)} style={styles.vehicleCard}>
            <View pointerEvents="none" style={styles.vehicleCanvas}>
              <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} />
            </View>
            <View style={styles.vehicleCopy}><Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model}</Text><Text style={styles.vehicleTrim}>{vehicle.year} · {vehicle.trim}</Text><Text style={styles.vehicleId}>{vehicle.id}</Text></View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        ))}
        {showcaseVehicles.length === 0 && <EmptyRow text="Vitrinde gösterilen araç bulunmuyor." />}

        <SectionHeader title="Aktif İlanlar" count={listings.length} />
        <View style={styles.listings}>
          {listings.map((listing) => <ListingCard key={listing.id} listing={listing} horizontal onPress={() => router.push(`/listing/${listing.id}`)} />)}
          {listings.length === 0 && <EmptyRow text="Bu satıcının aktif ilanı bulunmuyor." />}
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function SectionHeader({ title, count }: { title: string; count: number }) {
  return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionCount}>{count}</Text></View>;
}

function EmptyRow({ text }: { text: string }) {
  return <View style={styles.emptyRow}><Text style={styles.emptyText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxxl },
  profileCard: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  avatarFrame: { width: 62, height: 62, padding: 3, borderRadius: radius.md, borderWidth: 1, borderColor: '#C7D5DC' },
  goldFrame: { borderColor: '#B59017', backgroundColor: '#FFF8D8' },
  silverFrame: { borderColor: '#8B9AA2', backgroundColor: '#F2F5F6' },
  avatar: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF3F6' },
  avatarText: { color: colors.brandBlueDark, fontSize: 17, fontWeight: '800' },
  identity: { flex: 1, marginLeft: spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  username: { color: colors.muted, fontSize: 9, marginTop: 4 },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  level: { color: colors.ink, fontSize: 7, fontWeight: '900', backgroundColor: colors.primary, paddingHorizontal: 6, paddingVertical: 3 },
  levelTitle: { color: colors.brandBlue, fontSize: 9, fontWeight: '700' },
  followButton: { minWidth: 82, height: 35, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  followingButton: { backgroundColor: colors.surface },
  followText: { color: colors.surface, fontSize: 9, fontWeight: '800' },
  followingText: { color: colors.brandBlue },
  blockedState: { margin: spacing.lg, padding: spacing.xl, alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  blockedTitle: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: spacing.md },
  blockedText: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: spacing.sm },
  unblockButton: { minWidth: 160, height: 42, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, backgroundColor: colors.brandBlue },
  unblockButtonText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  reportButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingHorizontal: spacing.lg },
  reportButtonText: { color: colors.danger, fontSize: 9, fontWeight: '800' },
  stats: { flexDirection: 'row', marginTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  stat: { flex: 1, minHeight: 70, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  connections: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  connectionButton: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  connectionValue: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  connectionLabel: { marginTop: 3, color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  statValue: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 8, marginTop: 4 },
  assurance: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.lg, backgroundColor: colors.successSoft, borderWidth: 1, borderColor: '#C6E5D7' },
  assuranceCopy: { flex: 1, marginLeft: spacing.md },
  assuranceTitle: { color: colors.ink, fontSize: 10, fontWeight: '800' },
  assuranceText: { color: colors.muted, fontSize: 8, marginTop: 3 },
  blockButton: { height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.sm, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: colors.surface },
  blockText: { color: colors.danger, fontSize: 9, fontWeight: '800' },
  unblockText: { color: colors.brandBlue },
  galleryLink: { minHeight: 62, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  galleryLogo: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  galleryLogoText: { color: colors.primary, fontSize: 8, fontWeight: '900' },
  galleryCopy: { flex: 1, marginLeft: spacing.md },
  galleryTitle: { color: colors.ink, fontSize: 10, fontWeight: '800' },
  galleryText: { color: colors.muted, fontSize: 8, marginTop: 3 },
  sectionHeader: { height: 44, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  sectionTitle: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '800' },
  sectionCount: { minWidth: 22, paddingVertical: 3, textAlign: 'center', color: colors.muted, fontSize: 8, fontWeight: '700', backgroundColor: '#EEEEEE' },
  vehicleCard: { minHeight: 112, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  vehicleCanvas: { width: 150, height: 96, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: '#E9EBEE' },
  vehicleCanvasFill: { width: '100%', height: '100%' },
  vehicleCopy: { flex: 1, marginLeft: spacing.md },
  vehicleName: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  vehicleTrim: { color: colors.muted, fontSize: 9, marginTop: 4 },
  vehicleId: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginTop: 6, letterSpacing: 0.4 },
  listings: { gap: spacing.sm, padding: spacing.lg, backgroundColor: colors.background },
  emptyRow: { minHeight: 64, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyText: { color: colors.muted, fontSize: 9 },
  reviewCard: { padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  reviewTop: { flexDirection: 'row', alignItems: 'center' },
  reviewName: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '700' },
  reviewStars: { color: '#C99D00', fontSize: 10, letterSpacing: 1 },
  reviewTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: spacing.sm },
  reviewTag: { color: colors.success, fontSize: 7, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 4, borderWidth: 1, borderColor: '#B8DCCC', backgroundColor: colors.successSoft },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  missingTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
});
