import { useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState, ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import mobileAds, { AdEventType, AdsConsent, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { api } from '@/convex/_generated/api';
import { userFacingErrorMessage } from '@/lib/errorPresentation';

type Props = { listingGameId?: string; disabled?: boolean; onMessage: (message: string, success?: boolean) => void; style?: any; children?: ReactNode | ((busy: boolean) => ReactNode) };

// AdMob/UMP ham (çoğunlukla İngilizce) hatalarını kullanıcı dostu Türkçe mesaja çevirir.
// Zaten Türkçe olan kendi mesajlarımıza dokunmaz.
function friendlyAdError(message: string): string {
  const raw = message.toLowerCase();
  if (raw.includes('no form') || raw.includes("publisher's account") || raw.includes('account configuration') || raw.includes('consent')) {
    return 'Reklam altyapısı henüz tamamlanmadı (AdMob yapılandırması). Öne çıkarma kısa süre içinde aktifleşecek; şimdilik paket hakkını kullanabilirsin.';
  }
  if (raw.includes('no fill') || raw.includes('no ad')) {
    return 'Şu anda gösterilecek reklam bulunamadı. Paket hakkın varsa onu kullanabilir veya biraz sonra reklamı yeniden deneyebilirsin.';
  }
  if (raw.includes('network') || raw.includes('timeout') || raw.includes('internet')) {
    return 'Bağlantı sorunu nedeniyle reklam yüklenemedi. Bağlantını kontrol edip tekrar dene.';
  }
  return userFacingErrorMessage(message, 'Reklam şu anda başlatılamadı. Biraz sonra tekrar dene.');
}

export function RewardedPromotionButton({ listingGameId, disabled, onMessage, style, children }: Props) {
  const createIntent = useMutation(api.ads.createRewardIntent);
  const cancelIntent = useMutation(api.ads.cancelRewardIntent);
  const [nonce, setNonce] = useState<string>();
  const [pollNow, setPollNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [adClosed, setAdClosed] = useState(false);
  const earnedRef = useRef(false);
  const cleanupRef = useRef<() => void>(() => {});
  const verificationTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mountedRef = useRef(true);
  const messageRef = useRef(onMessage);
  messageRef.current = onMessage;

  const finish = (message?: string, success = false) => {
    cleanupRef.current();
    clearTimeout(verificationTimerRef.current);
    if (!mountedRef.current) return;
    setBusy(false); setNonce(undefined);
    if (message) messageRef.current(message, success);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupRef.current();
      clearTimeout(verificationTimerRef.current);
    };
  }, []);
  const intentStatus = useQuery(api.ads.intentStatus, nonce ? { nonce, refreshKey: Math.floor(pollNow / 2_000) } : 'skip');

  useEffect(() => {
    if (!nonce) return;
    const timer = setInterval(() => setPollNow(Date.now()), 2_000);
    return () => clearInterval(timer);
  }, [nonce]);

  useEffect(() => {
    // SSV may complete while the full-screen ad is still visible. Keep its
    // close listener alive and show the result only after returning to the app.
    if (!nonce || !adClosed) return;
    if (intentStatus?.state === 'completed') {
      finish('İlanınızın öne çıkarma süresine 3 saat eklendi.', true);
    } else if (intentStatus?.state === 'expired') {
      finish();
    }
  }, [intentStatus?.state, adClosed, nonce]);

  const start = async () => {
    if (!listingGameId || busy || nonce || disabled) return;
    let createdNonce: string | undefined;
    setBusy(true); setAdClosed(false); earnedRef.current = false;
    const cancelPending = () => {
      if (createdNonce) void cancelIntent({ nonce: createdNonce }).catch(() => {});
    };
    // Opt-in for registered test devices using our own SSV-configured ad unit.
    const sampleAd = __DEV__ && process.env.EXPO_PUBLIC_ADMOB_SSV_TEST !== '1';
    try {
      if (__DEV__ && !sampleAd) await mobileAds().setRequestConfiguration({ testDeviceIdentifiers: ['EMULATOR'] });
      // UMP can fail when no form is configured or when a previous consent
      // response must be reused. Its own guidance says an ad request should
      // still be attempted with the consent state from the prior session.
      await AdsConsent.gatherConsent({ tagForUnderAgeOfConsent: false }).catch((error: unknown) => {
        console.log('[ad-consent-warning]', error instanceof Error ? error.message : String(error));
      });
      await mobileAds().initialize();
      if (!mountedRef.current) return;
      // Google's sample unit demonstrates playback, not our live SSV reward flow.
      // Never reserve a real promotion right for a sample ad.
      const intent = sampleAd ? undefined : await createIntent({ listingGameId });
      createdNonce = intent?.nonce;
      if (!mountedRef.current) { cancelPending(); return; }
      setNonce(createdNonce);
      const productionUnit = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID;
      const adUnitId = sampleAd ? TestIds.REWARDED : productionUnit;
      if (!adUnitId) throw new Error('Bu sürümde reklam birimi yapılandırılmamış.');
      const ad = RewardedAd.createForAdRequest(adUnitId, {
        requestNonPersonalizedAdsOnly: true,
        ...(intent ? { serverSideVerificationOptions: { userId: intent.accountToken, customData: intent.nonce } } : {}),
      });
      let loadTimer: ReturnType<typeof setTimeout>;
      const fail = (message: string) => { cancelPending(); finish(friendlyAdError(message)); };
      const unsubLoaded = ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        clearTimeout(loadTimer);
        void ad.show().catch(() => fail('Reklam gösterilemedi. Lütfen tekrar deneyin.'));
      });
      const unsubEarned = ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earnedRef.current = true; });
      const unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
        cleanupRef.current();
        setAdClosed(true);
        if (!earnedRef.current) { fail('Reklam tamamlanmadı; öne çıkarma hakkı kullanılmadı.'); return; }
        if (sampleAd) { finish(); return; }
        // Continue checking silently for late SSV approval, without a delay popup.
        verificationTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setBusy(false);
        }, 30_000);
      });
      const unsubError = ad.addAdEventListener(AdEventType.ERROR, (error) => {
        fail(error.message || 'Reklam yüklenemedi.');
      });
      cleanupRef.current = () => { clearTimeout(loadTimer); unsubLoaded(); unsubEarned(); unsubClosed(); unsubError(); };
      loadTimer = setTimeout(() => fail('Reklam yüklenemedi. Lütfen tekrar deneyin.'), 30_000);
      ad.load();
    } catch (error) {
      cancelPending();
      finish(friendlyAdError(error instanceof Error ? error.message : 'Reklam başlatılamadı.'));
    }
  };

  return (
    <Pressable accessibilityLabel="3 saat öne çıkarmak için reklam izle" disabled={!listingGameId || disabled || busy || !!nonce} onPress={start} style={style || [styles.button, (!listingGameId || disabled || busy || !!nonce) && styles.disabled]}>
      {typeof children === 'function' ? children(busy) : children || <Text style={styles.text}>{busy ? 'Reklam doğrulanıyor…' : 'Reklam İzle · 3 Saat Öne Çıkar'}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({ button: { minHeight: 52, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00698C' }, disabled: { backgroundColor: '#AEB9BE' }, text: { color: '#FFF', fontSize: 10, fontWeight: '900', textAlign: 'center' } });
