import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { ListingCard } from '@/components/ui/ListingCard';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { ContentReportButton } from '@/components/ui/ReportDialog';
import { colors, radius, spacing } from '@/constants/theme';
import { reviewTagLabel } from '@/data/reputation';

import { BadgeChip } from '@/components/ui/BadgeChip';
import { confirmFollowToggle } from '@/lib/followConfirm';
import { usePlayerReviews, usePublicProfile, useToggleBlockMutation, useToggleFollowMutation } from '@/hooks/api';
import { useVehiclesByIds } from '@/hooks/useMarketData';
import { useSellerListingsPaged } from '@/hooks/useMarketData';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { followerCountForDisplay } from '@/lib/profileStats';
import { errorMessage } from '@/lib/errors';

export default function PublicPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const profile = usePublicProfile(id);
  const profileReviews = usePlayerReviews(id);
  const toggleFollowPlayer = useToggleFollowMutation();
  const toggleBlockPlayer = useToggleBlockMutation();
  const promotionNow = useMinuteNow();

  const { items: listings, loadMore, canLoadMore } = useSellerListingsPaged(id as string);

  const vehicles = useVehiclesByIds(profile?.showcaseVehicleIds ?? []);
  const isFollowing = profile?.isFollowing ?? false;
  const showcaseVehicles = profile?.showcaseVehicleIds
    .slice(0, MAX_SHOWCASE_VEHICLES)
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id) ?? [];
  const [selectedShowcaseId, setSelectedShowcaseId] = useState<string>();
  const [profileActionsOpen, setProfileActionsOpen] = useState(false);
  const selectedShowcaseVehicle = showcaseVehicles.find((vehicle) => vehicle?.id === selectedShowcaseId)
    ?? showcaseVehicles[0];

  if (id && profile === undefined) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} /><ScreenState kind="loading" title="Satıcı profili yükleniyor" /></ScreenSafeArea>;
  }

  if (!profile) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} /><View style={styles.missing}><AppIcon name="shield" size={30} color={colors.subtle} /><Text style={styles.missingTitle}>Satıcı profili bulunamadı.</Text></View></ScreenSafeArea>;
  }

  const successRate = profile.saleCount > 0 ? Math.round((profile.successfulSaleCount / profile.saleCount) * 100) : 0;
  const reviewCount = profile.reviewCount;
  const rating = profile.rating;

  if (!profile.isSelf && (profile.isBlocked || profile.blockedByProfile)) {
    return <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} />
      <View style={styles.blockedState}>
        <AppIcon name="shield" size={36} color={colors.subtle} />
        <Text style={styles.blockedTitle}>Bu profil gizlendi.</Text>
        <Text style={styles.blockedText}>{profile.isBlocked ? 'Engeli kaldırana kadar profil, ilanlar, galeri ve değerlendirmeler gösterilmez.' : 'Bu oyuncu sizi engellediği için profili ve içerikleri gösterilemiyor.'}</Text>
        {profile.isBlocked ? <Pressable onPress={() => toggleBlockPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Engel kaldırılamadı', errorMessage(error)))} style={styles.unblockButton}><Text style={styles.unblockButtonText}>Engeli Kaldır</Text></Pressable> : null}
        <ContentReportButton targetType="profile" targetPlayerId={profile.id} style={styles.reportButton} textStyle={styles.reportButtonText} />
      </View>
    </ScreenSafeArea>;
  }

  if (profile.gallery) return <Redirect href={`/gallery/${profile.id}`} />;

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Satıcı Profili" compact onBack={() => router.back()} />

      <FlatList
        data={listings}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View style={styles.profileCard}>
              <View style={styles.profileIdentityRow}>
                <PlayerAvatar style={profile.avatarStyle} frame={profile.profileFrame} size={68} />
                <View style={styles.identity}>
                  <View style={styles.nameRow}><Text style={styles.name}>{profile.displayName}</Text><BadgeChip badgeId={profile.equippedBadgeId} /></View>
                  <Text style={styles.username}>@{profile.username} · {profile.city}</Text>
                  <View style={styles.levelRow}><Text style={styles.level}>SEVİYE {profile.level}</Text><Text style={styles.levelTitle}>{profile.levelTitle}</Text></View>
                </View>
              </View>
              {!profile.isSelf && profile.role === 'player' ? <View style={styles.profileHeaderActions}>
                <Pressable accessibilityLabel={isFollowing ? 'Takipten çık' : 'Takip et'} onPress={() => confirmFollowToggle(isFollowing, profile.displayName, () => toggleFollowPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Takip işlemi başarısız', errorMessage(error))))} style={[styles.followButton, isFollowing && styles.followingButton]}>
                  <AppIcon name={isFollowing ? 'verified' : 'add'} size={14} color={isFollowing ? colors.brandBlue : colors.surface} />
                  <Text style={[styles.followText, isFollowing && styles.followingText]}>{isFollowing ? 'Takipte' : 'Takip Et'}</Text>
                </Pressable>
                <View style={styles.profileActionsAnchor}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Oyuncu işlemlerini aç"
                    accessibilityState={{ expanded: profileActionsOpen }}
                    onPress={() => setProfileActionsOpen((open) => !open)}
                    style={({ pressed }) => [styles.profileActionsButton, pressed && styles.profileActionsPressed]}
                  >
                    <AppIcon name="more" size={19} color={colors.muted} />
                  </Pressable>
                  {profileActionsOpen ? <View style={styles.profileActionsMenu}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Oyuncuyu engelle"
                      onPress={() => {
                        setProfileActionsOpen(false);
                        Alert.alert('Oyuncuyu engelle', 'Takipleşme kaldırılır ve bu oyuncunun içerikleri gizlenir.', [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Engelle', style: 'destructive', onPress: () => toggleBlockPlayer({ targetPlayerId: profile.id as any }).catch((error) => Alert.alert('Oyuncu engellenemedi', errorMessage(error))) }]);
                      }}
                      style={styles.profileActionItem}
                    >
                      <AppIcon name="shield" size={16} color={colors.danger} />
                      <View style={styles.profileActionCopy}><Text style={styles.profileActionTitle}>Oyuncuyu Engelle</Text><Text style={styles.profileActionDescription}>İçeriklerini gizle ve takibi kaldır</Text></View>
                    </Pressable>
                    <ContentReportButton targetType="profile" targetPlayerId={profile.id} style={styles.profileActionItem} textStyle={styles.profileActionTitle} />
                  </View> : null}
                </View>
              </View> : null}
            </View>

            {profile.role === 'player' && (
              <>
                <View style={styles.stats}>
                  <Stat value={rating.toFixed(1)} label="yıldız" />
                  <Stat value={`${reviewCount}`} label="değerlendirme" />
                  <Stat value={`${profile.saleCount}`} label="toplam satış" />
                  <Stat value={`${profile.successfulSaleCount}`} label={`başarılı · %${successRate}`} />
                </View>

                <View style={styles.connections}>
                  <Pressable
                    accessibilityLabel="Takipçiler"
                    disabled={!profile.isSelf}
                    onPress={profile.isSelf ? () => router.push(`/player-connections/${profile.id}?tab=followers`) : undefined}
                    style={styles.connectionButton}
                  >
                    <Text style={styles.connectionValue}>{profile.followerCount}</Text>
                    <Text style={styles.connectionLabel}>Takipçi</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel="Takip edilenler"
                    disabled={!profile.isSelf}
                    onPress={profile.isSelf ? () => router.push(`/player-connections/${profile.id}?tab=following`) : undefined}
                    style={styles.connectionButton}
                  >
                    <Text style={styles.connectionValue}>{profile.followingCount}</Text>
                    <Text style={styles.connectionLabel}>Takip</Text>
                  </Pressable>
                </View>

                <View style={styles.assurance}>
                  <AppIcon name="verified" size={19} color={colors.success} />
                  <View style={styles.assuranceCopy}><Text style={styles.assuranceTitle}>Oyuncu pazar profili</Text><Text style={styles.assuranceText}>{rating.toFixed(1)} / 5 yıldız · {reviewCount} oyuncu değerlendirmesi · {followerCountForDisplay(profile.followerCount)} takipçi</Text></View>
                </View>
              </>
            )}

            {profileReviews.length > 0 && <><SectionHeader title="Son Değerlendirmeler" count={profileReviews.length} />{profileReviews.slice(0, 3).map((review) => <View key={review.id} style={styles.reviewCard}><View style={styles.reviewTop}><Text style={styles.reviewName}>{review.reviewerName}</Text><Text style={styles.reviewStars}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text></View><View style={styles.reviewTags}>{review.tagIds.map((tagId) => <Text key={tagId} style={styles.reviewTag}>{reviewTagLabel(tagId as any)}</Text>)}</View></View>)}</>}

            {profile.role !== 'player' && !profile.isSelf ? (
              <Pressable onPress={() => router.push('/support/new')} style={{ margin: spacing.lg, padding: spacing.md, backgroundColor: colors.primary, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm }}>
                <AppIcon name="shield" size={20} color={colors.ink} />
                <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '800' }}>Destek / Sıkıntı Bildir</Text>
              </Pressable>
            ) : null}

            <SectionHeader title="Vitrin Garajı" count={showcaseVehicles.length} />
            {selectedShowcaseVehicle ? (
              <View style={styles.showcaseViewer}>
                <View style={styles.showcase3d}>
                  <VehiclePhoto
                    photoUrls={selectedShowcaseVehicle.photoUrls}
                    label={selectedShowcaseVehicle.categoryLabel}
                    resizeMode="cover"
                    style={styles.showcasePhoto}
                  />
                </View>
                <View style={styles.showcaseViewerFooter}>
                  <View style={styles.vehicleCopy}>
                    <Text style={styles.vehicleName}>{selectedShowcaseVehicle.brand} {selectedShowcaseVehicle.model}</Text>
                    <Text style={styles.vehicleTrim}>{selectedShowcaseVehicle.year} · {selectedShowcaseVehicle.trim}</Text>
                    <Text style={styles.vehicleId}>{selectedShowcaseVehicle.id}</Text>
                  </View>
                  <Pressable
                    accessibilityLabel={`${selectedShowcaseVehicle.brand} ${selectedShowcaseVehicle.model} aracını incele`}
                    onPress={() => router.push(`/vehicle/${selectedShowcaseVehicle.id}`)}
                    style={styles.inspectVehicleButton}
                  >
                    <Text style={styles.inspectVehicleText}>İNCELE</Text>
                    <AppIcon name="right" size={13} color={colors.surface} />
                  </Pressable>
                </View>
                {showcaseVehicles.length > 1 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.showcasePicker}>
                    {showcaseVehicles.map((vehicle) => vehicle && (
                      <Pressable
                        key={vehicle.id}
                        accessibilityLabel={`${vehicle.brand} ${vehicle.model} aracını 3D vitrinde göster`}
                        accessibilityState={{ selected: vehicle.id === selectedShowcaseVehicle.id }}
                        onPress={() => setSelectedShowcaseId(vehicle.id)}
                        style={[styles.showcasePickerItem, vehicle.id === selectedShowcaseVehicle.id && styles.showcasePickerItemSelected]}
                      >
                        <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} compact style={styles.showcasePickerPhoto} resizeMode="contain" />
                        <Text numberOfLines={1} style={styles.showcasePickerName}>{vehicle.brand} {vehicle.model}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            ) : null}
            {showcaseVehicles.length === 0 && <EmptyRow text="Vitrinde gösterilen araç bulunmuyor." />}

            {profile.role === 'player' && (
              <SectionHeader title="Aktif İlanlar" count={listings.length} />
            )}
          </>
        }
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        renderItem={({ item: listing }) => {
          if (profile.role !== 'player') return null;
          return <View style={styles.listings}><ListingCard key={listing.id} listing={listing} horizontal now={promotionNow} onPress={() => router.push(`/listing/${listing.id}`)} /></View>
        }}
        ListEmptyComponent={
          profile.role === 'player' ? <EmptyRow text="Bu satıcının aktif ilanı bulunmuyor." /> : null
        }
      />
    </ScreenSafeArea>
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
  profileCard: { position: 'relative', zIndex: 4, padding: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  profileIdentityRow: { flexDirection: 'row', alignItems: 'center' },
  avatarFrame: { width: 62, height: 62, padding: 3, borderRadius: radius.md, borderWidth: 1, borderColor: '#C7D5DC' },
  goldFrame: { borderColor: '#B59017', backgroundColor: '#FFF8D8' },
  silverFrame: { borderColor: '#8B9AA2', backgroundColor: '#F2F5F6' },
  avatar: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF3F6' },
  avatarText: { color: colors.brandBlueDark, fontSize: 17, fontWeight: '800' },
  identity: { flex: 1, minWidth: 0, marginLeft: spacing.md },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  username: { color: colors.muted, fontSize: 9, marginTop: 4 },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  level: { color: colors.ink, fontSize: 7, fontWeight: '900', backgroundColor: colors.primary, paddingHorizontal: 6, paddingVertical: 3 },
  levelTitle: { color: colors.brandBlue, fontSize: 9, fontWeight: '700' },
  followButton: { minWidth: 82, height: 35, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  followingButton: { backgroundColor: colors.surface },
  followText: { color: colors.surface, fontSize: 9, fontWeight: '800' },
  followingText: { color: colors.brandBlue },
  profileHeaderActions: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 6, marginTop: spacing.md },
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
  badgeInline: { color: '#9A6E00', fontSize: 9, fontWeight: '900', backgroundColor: '#FFF4D6', borderWidth: 1, borderColor: '#E4C766', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  assuranceText: { color: colors.muted, fontSize: 8, marginTop: 3 },
  profileActionsAnchor: { position: 'relative', zIndex: 5 },
  profileActionsButton: { width: 36, height: 35, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  profileActionsPressed: { opacity: 0.65 },
  profileActionsMenu: { position: 'absolute', width: 236, top: 41, right: 0, zIndex: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface, boxShadow: '0 5px 18px rgba(0,0,0,0.18)' },
  profileActionItem: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.surface },
  profileActionCopy: { flex: 1, minWidth: 0 },
  profileActionTitle: { color: colors.danger, fontSize: 10, fontWeight: '800' },
  profileActionDescription: { marginTop: 2, color: colors.muted, fontSize: 7 },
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
  showcaseViewer: { marginHorizontal: spacing.lg, marginBottom: spacing.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  showcase3d: { width: '100%', height: 230, backgroundColor: '#E9EBEE' },
  showcasePhoto: { width: '100%', height: '100%' },
  showcaseViewerFooter: { minHeight: 70, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  inspectVehicleButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: colors.brandBlue },
  inspectVehicleText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  showcasePicker: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  showcasePickerItem: { width: 94, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.background },
  showcasePickerItemSelected: { borderWidth: 2, borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  showcasePickerPhoto: { width: '100%', height: 62, borderRadius: 0 },
  showcasePickerName: { padding: 6, color: colors.text, fontSize: 8, fontWeight: '800' },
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
