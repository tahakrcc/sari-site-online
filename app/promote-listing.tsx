import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RewardedPromotionButton } from '@/components/ads/RewardedPromotionButton';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAnyListing } from '@/hooks/api';
import { useAdPromotionMutations, useAdPromotionStatus } from '@/hooks/api/useAds';
import { useScreenNow } from '@/hooks/useScreenNow';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { errorMessage } from '@/lib/errors';
import { useSafeRouter } from '@/lib/navigation';
import { isListingPromoted, promotionRemainingLabel } from '@/lib/promotion';
import { usePlayerStore } from '@/store/player';
import { isUnlimitedPromotionRights } from '@/shared/economyPrivileges';

export default function PromoteListingScreen() {
  const router = useSafeRouter();
  const params = useLocalSearchParams<{ listingId?: string }>();
  const listingId = typeof params.listingId === 'string' ? params.listingId : undefined;
  const listing = useAnyListing(listingId);
  const playerId = usePlayerStore((state) => state.player.id);
  const status = useAdPromotionStatus();
  const { usePackageRight } = useAdPromotionMutations();
  const [usingRight, setUsingRight] = useState(false);
  const usingRightRef = useRef(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const now = useScreenNow(1000);
  const pendingAd = useQuery(api.ads.pendingIntent, listingId ? { listingGameId: listingId, refreshKey: Math.floor(now / 60_000) } : 'skip');

  const onMessage = useCallback((next: string, ok = false) => {
    setMessage(next);
    setSuccess(ok);
  }, []);

  const goToMyListings = () => router.replace('/my-listings');

  if (!listingId) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="İlanı Öne Çıkar" compact onBack={() => router.back()} />
        <View style={styles.state}>
          <ScreenState
            kind="empty"
            icon="car"
            title="Öne çıkarılacak ilan seçilmedi"
            description="İlanlarım sayfasında öne çıkarmak istediğin aracın düğmesine dokun."
            actionLabel="İlanlarıma Dön"
            onAction={goToMyListings}
          />
        </View>
      </ScreenSafeArea>
    );
  }

  if (listing === undefined || !playerId) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="İlanı Öne Çıkar" compact onBack={() => router.back()} />
        <View style={styles.state}>
          <ScreenState kind="loading" title="İlan hazırlanıyor" description="Öne çıkarma seçenekleri kontrol ediliyor." />
        </View>
      </ScreenSafeArea>
    );
  }

  const isOwnedActiveListing = Boolean(
    listing
    && listing.sellerId === playerId
    && listing.availabilityStatus === 'active',
  );

  if (!listing || !isOwnedActiveListing) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="İlanı Öne Çıkar" compact onBack={() => router.back()} />
        <View style={styles.state}>
          <ScreenState
            kind="empty"
            icon="document"
            title="Bu ilan öne çıkarılamıyor"
            description="İlan kaldırılmış, satılmış veya artık hesabına ait olmayabilir. Başka bir ilanını seçebilirsin."
            actionLabel="İlanlarıma Dön"
            onAction={goToMyListings}
          />
        </View>
      </ScreenSafeArea>
    );
  }

  const promoted = isListingPromoted(listing, now);
  const remaining = promotionRemainingLabel(listing.promotionExpiresAt, now);
  const packageRights = status?.availablePackageRights ?? 0;
  const unlimitedPackageRights = isUnlimitedPromotionRights(packageRights);
  const remainingAds = status?.remainingToday ?? 0;
  const statusLoading = status === undefined;

  const useRight = async () => {
    if (usingRightRef.current || usingRight || packageRights <= 0) return;
    usingRightRef.current = true;
    setUsingRight(true);
    onMessage('Jeton kullanılıyor…');
    try {
      await usePackageRight({ listingGameId: listing.id });
      onMessage('İlanının öne çıkarma süresine 3 saat eklendi.', true);
    } catch (error) {
      onMessage(errorMessage(error, 'İlan şu anda öne çıkarılamadı. Lütfen tekrar dene.'));
    } finally {
      usingRightRef.current = false;
      setUsingRight(false);
    }
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="İlanı Öne Çıkar" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.listingCard}>
          <VehiclePhoto photoUrls={listing.photoUrls} model3d={listing.model3d} label={listing.categoryLabel} compact style={styles.photo} />
          <View style={styles.listingCopy}>
            <Text style={styles.eyebrow}>SEÇİLEN İLAN</Text>
            <Text style={styles.listingTitle} numberOfLines={2}>{listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`}</Text>
            <Text style={styles.listingMeta}>{formatPrice(listing.price)} · {listing.location}</Text>
            {promoted ? (
              <Text style={styles.activePromotion}>{remaining ? `KALAN SÜRE · ${remaining}` : 'ŞU ANDA ÖNE ÇIKIYOR'}</Text>
            ) : <Text style={styles.readyText}>ÖNE ÇIKARMAYA HAZIR</Text>}
          </View>
        </View>

        <View style={styles.policy}>
          <AppIcon name="shield" size={22} color={colors.success} />
          <View style={styles.policyCopy}>
            <Text style={styles.policyTitle}>Her kullanım 3 saat ekler</Text>
            <Text style={styles.policyText}>İlan zaten öne çıkıyorsa yeni süre kalan sürenin üzerine eklenir. Oyun paran harcanmaz.</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>YÖNTEM SEÇ</Text>

        <View style={styles.methodCard}>
          <View style={styles.methodHeader}>
            <View style={styles.methodIcon}><AppIcon name="megaphone" size={20} color={colors.brandBlue} /></View>
            <View style={styles.methodCopy}>
              <Text style={styles.methodTitle}>Reklam İzle</Text>
              <Text style={styles.methodText}>{statusLoading ? 'Günlük hakkın kontrol ediliyor…' : `Bugün ${remainingAds}/${status.dailyLimit} hakkın kaldı`}</Text>
            </View>
          </View>
          <RewardedPromotionButton
            listingGameId={listing.id}
            resumeNonce={pendingAd && pendingAd.expiresAt > now ? pendingAd.nonce : undefined}
            disabled={statusLoading || pendingAd === undefined || remainingAds <= 0}
            onMessage={onMessage}
            style={[styles.adButton, (statusLoading || remainingAds <= 0) && styles.buttonDisabled]}
          >
            {(busy, label) => <Text style={styles.adButtonText}>{busy ? label : remainingAds > 0 ? 'REKLAM İZLE · 3 SAAT' : 'GÜNLÜK REKLAM HAKKI DOLDU'}</Text>}
          </RewardedPromotionButton>
        </View>

        <View style={styles.methodCard}>
          <View style={styles.methodHeader}>
            <View style={[styles.methodIcon, styles.tokenIcon]}><AppIcon name="rare" size={20} color={colors.primaryDark} /></View>
            <View style={styles.methodCopy}>
              <Text style={styles.methodTitle}>Jeton Kullan</Text>
              <Text style={styles.methodText}>{statusLoading ? 'Jetonların kontrol ediliyor…' : unlimitedPackageRights ? 'Sınırsız öne çıkarma jetonun var' : `${packageRights} öne çıkarma jetonun var`}</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bir öne çıkarma jetonu kullan"
            disabled={statusLoading || packageRights <= 0 || usingRight}
            onPress={() => void useRight()}
            style={[styles.tokenButton, (statusLoading || packageRights <= 0 || usingRight) && styles.buttonDisabled]}
          >
            <Text style={styles.tokenButtonText}>{usingRight ? 'JETON KULLANILIYOR…' : unlimitedPackageRights ? 'SINIRSIZ HAKTAN KULLAN · 3 SAAT' : packageRights > 0 ? '1 JETON KULLAN · 3 SAAT' : 'KULLANILABİLİR JETON YOK'}</Text>
          </Pressable>
        </View>

        {message ? (
          <View accessibilityLiveRegion="polite" style={[styles.messageCard, success ? styles.successCard : styles.errorCard]}>
            <AppIcon name={success ? 'verified' : 'info'} size={17} color={success ? colors.success : colors.danger} />
            <Text style={[styles.message, success && styles.successMessage]}>{message}</Text>
          </View>
        ) : null}
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  state: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  listingCard: { minHeight: 116, flexDirection: 'row', padding: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, borderRadius: radius.lg, backgroundColor: '#F2F8FA' },
  photo: { width: 118, minHeight: 88, borderRadius: radius.md, overflow: 'hidden' },
  listingCopy: { flex: 1, justifyContent: 'center', marginLeft: spacing.md },
  eyebrow: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  listingTitle: { color: colors.ink, fontSize: 14, lineHeight: 19, fontWeight: '900', marginTop: 5 },
  listingMeta: { color: colors.muted, fontSize: 9, marginTop: 5 },
  activePromotion: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', marginTop: 7, fontVariant: ['tabular-nums'] },
  readyText: { color: colors.success, fontSize: 8, fontWeight: '900', marginTop: 7 },
  policy: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.lg, borderWidth: 1, borderColor: '#BFDCCE', borderRadius: radius.md, backgroundColor: colors.successSoft },
  policyCopy: { flex: 1, marginLeft: spacing.md },
  policyTitle: { color: colors.success, fontSize: 11, fontWeight: '900' },
  policyText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 },
  sectionTitle: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.7, marginTop: spacing.sm },
  methodCard: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  methodHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  methodIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.infoSoft },
  tokenIcon: { backgroundColor: '#FFF5C9' },
  methodCopy: { flex: 1, marginLeft: spacing.md },
  methodTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  methodText: { color: colors.muted, fontSize: 9, marginTop: 4 },
  adButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.brandBlue },
  adButtonText: { color: colors.surface, fontSize: 10, fontWeight: '900', textAlign: 'center' },
  tokenButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  tokenButtonText: { color: colors.ink, fontSize: 10, fontWeight: '900', textAlign: 'center' },
  buttonDisabled: { backgroundColor: '#AEB9BE' },
  messageCard: { minHeight: 48, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderRadius: radius.md },
  successCard: { borderColor: '#BFDCCE', backgroundColor: colors.successSoft },
  errorCard: { borderColor: '#FCA5A5', backgroundColor: '#FFF1F1' },
  message: { flex: 1, color: colors.danger, fontSize: 9, lineHeight: 15, fontWeight: '700', marginLeft: spacing.sm },
  successMessage: { color: colors.success },
});
