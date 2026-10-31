import { useMutation } from 'convex/react';
import { useRewardIntentStatus } from '@/hooks/useRewardIntentStatus';
import { useEffect, useRef, useState, ReactNode } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import mobileAds, { AdEventType, AdsConsent, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { api } from '@/convex/_generated/api';
import { allowsLocalTestReward, usesSampleRewardedAd } from '@/lib/rewardedAdMode';
import { friendlyAdError } from '@/lib/rewardedAdError';
import { startFlowTiming, type FlowStage } from '@/lib/flowPerformance';

let adsInitialization: Promise<unknown> | null = null;
let adsPreparation: Promise<void> | null = null;
const initializeAdsOnce = () => {
  if (!adsInitialization) {
    adsInitialization = mobileAds().initialize().catch(error => {
      adsInitialization = null;
      throw error;
    });
  }
  return adsInitialization;
};
const timeStage = async <T,>(stage: FlowStage, operation: () => Promise<T>): Promise<T> => {
  const finish = startFlowTiming(stage);
  try {
    const result = await operation();
    finish('success');
    return result;
  } catch (error) {
    finish('error');
    throw error;
  }
};
const prepareAdsOnce = (sampleAd: boolean) => {
  if (!adsPreparation) {
    adsPreparation = (async () => {
      if (__DEV__ && !sampleAd) await mobileAds().setRequestConfiguration({ testDeviceIdentifiers: ['EMULATOR'] });
      // Refresh UMP once per app launch, before SDK initialization can preload ads.
      const consent = await timeStage('rewarded_ad_consent', () =>
        AdsConsent.gatherConsent({ tagForUnderAgeOfConsent: false }).catch(() => AdsConsent.getConsentInfo()));
      if (!consent.canRequestAds) throw new Error('consent: reklam izni henüz hazır değil');
      await timeStage('rewarded_ad_sdk', initializeAdsOnce);
    })().catch(error => {
      adsPreparation = null;
      throw error;
    });
  }
  return adsPreparation;
};

type Props = { resumeNonce?: string; purpose?: 'promotion' | 'quiz' | 'chest' | 'wheel'; onBusyChange?: (busy: boolean) => void; listingGameId?: string; disabled?: boolean; onMessage: (message: string, success?: boolean) => void; style?: any; children?: ReactNode | ((busy: boolean, label: string) => ReactNode) };

export function RewardedPromotionButton({ listingGameId, purpose = 'promotion', resumeNonce, onBusyChange, disabled, onMessage, style, children }: Props) {
  const sampleAd = usesSampleRewardedAd(__DEV__, process.env.EXPO_PUBLIC_ADMOB_SSV_TEST, process.env.EXPO_PUBLIC_CONVEX_URL);
  const localTestReward = allowsLocalTestReward(__DEV__, process.env.EXPO_PUBLIC_CONVEX_URL);
  const completeLocalTestReward = useMutation(api.ads.completeLocalTestReward);
  const createIntent = useMutation(api.ads.createRewardIntent);
  const createQuizIntent = useMutation(api.carQuizAds.createIntent);
  const createChestIntent = useMutation(api.tkChests.createAdIntent);
  const createWheelIntent = useMutation(api.dailyWheel.createAdIntent);
  const cancelQuizIntent = useMutation(api.carQuizAds.cancelIntent);
  const cancelChestIntent = useMutation(api.tkChests.cancelAdIntent);
  const cancelWheelIntent = useMutation(api.dailyWheel.cancelAdIntent);
  const cancelIntent = useMutation(api.ads.cancelRewardIntent);
  const [nonce, setNonce] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState('Reklam yükleniyor…');
  const busyRef = useRef(false);
  const [adClosed, setAdClosed] = useState(false);
  const earnedRef = useRef(false);
  const cleanupRef = useRef<() => void>(() => {});
  const mountedRef = useRef(true);
  const prepareTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const loadTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  // Only a newly reserved, not-yet-shown ad can be abandoned safely.
  const abandonedLoadRef = useRef<(() => void) | null>(null);
  const messageRef = useRef(onMessage);
  messageRef.current = onMessage;

  const finish = (message?: string, success = false) => {
    cleanupRef.current();
    prepareTiming.current?.(success ? 'success' : 'error'); prepareTiming.current = null;
    loadTiming.current?.(success ? 'success' : 'error'); loadTiming.current = null;
    abandonedLoadRef.current = null;
    busyRef.current = false;
    if (!mountedRef.current) return;
    setBusy(false); setNonce(undefined);
    if (message) messageRef.current(message, success);
  };

  useEffect(() => {
    mountedRef.current = true;
    if (!resumeNonce) void prepareAdsOnce(sampleAd).catch(() => {});
    return () => {
      mountedRef.current = false;
      prepareTiming.current?.('cancelled'); prepareTiming.current = null;
      loadTiming.current?.('cancelled'); loadTiming.current = null;
      abandonedLoadRef.current?.();
      abandonedLoadRef.current = null;
      cleanupRef.current();
    };
  }, []);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => {
    if (!resumeNonce || busyRef.current) return;
    if (sampleAd) return;
    busyRef.current = true; setBusy(true); setNonce(resumeNonce); setAdClosed(true);
    setPhaseLabel('Reklam onayı bekleniyor…');
  }, [resumeNonce, sampleAd]);
  const intentStatus = useRewardIntentStatus(nonce, purpose);

  useEffect(() => {
    // SSV may complete while the full-screen ad is still visible. Keep its
    // close listener alive and show the result only after returning to the app.
    if (!nonce || !adClosed) return;
    if (sampleAd && !localTestReward) { finish('Test reklamı tamamlandı; gerçek ödül verilmedi.'); return; }
    if (intentStatus?.state === 'completed') {
      finish(purpose === 'wheel' ? 'Reklamlı çark ödülün hesabına eklendi.' : purpose === 'chest' ? 'Şehir Sandığı envanterine eklendi.' : purpose === 'quiz' ? 'Yeni beş soruluk turun açıldı.' : 'İlanınızın öne çıkarma süresine 3 saat eklendi.', true);
    } else if (intentStatus?.state === 'expired') {
      finish('Reklam doğrulaması tamamlanamadı. Biraz sonra tekrar deneyebilirsin.');
    }
  }, [intentStatus?.state, adClosed, nonce, sampleAd, localTestReward]);

  useEffect(() => {
    if (!nonce || !adClosed || intentStatus?.state === 'completed' || intentStatus?.state === 'expired') return;
    const timer = setTimeout(() => {
      if (!mountedRef.current) return;
      // Keep the live receipt subscription and prevent a second ad, but release
      // the parent screen's busy state while Google retries its callback.
      busyRef.current = false; setBusy(false);
      setPhaseLabel('Onay bekleniyor · Tekrar reklam izleme');
      messageRef.current('Reklam tamamlandı. Onay gelince ödülün otomatik eklenecek; bu sayfadan çıkabilirsin.');
    }, 8_000);
    return () => clearTimeout(timer);
  }, [nonce, adClosed, intentStatus?.state]);

  const start = async () => {
    if ((purpose === 'promotion' && !listingGameId) || busyRef.current || busy || nonce || disabled) return;
    busyRef.current = true;
    prepareTiming.current = startFlowTiming('rewarded_ad_prepare');
    setPhaseLabel('Reklam yükleniyor…');
    messageRef.current('');
    let createdNonce: string | undefined;
    setBusy(true); setAdClosed(false); earnedRef.current = false;
    const cancelPending = () => {
      if (createdNonce) void (purpose === 'wheel' ? cancelWheelIntent : purpose === 'chest' ? cancelChestIntent : purpose === 'quiz' ? cancelQuizIntent : cancelIntent)({ nonce: createdNonce }).catch(() => {});
    };
    // Opt-in for registered test devices using our own SSV-configured ad unit.
    try {
      setPhaseLabel('Reklam sistemi hazırlanıyor…');
      await prepareAdsOnce(sampleAd);
      if (!mountedRef.current) return;
      // Reset an old local pending attempt before showing a fresh sample ad.
      if (localTestReward && resumeNonce) await (purpose === 'wheel' ? cancelWheelIntent : purpose === 'chest' ? cancelChestIntent : purpose === 'quiz' ? cancelQuizIntent : cancelIntent)({ nonce: resumeNonce });
      setPhaseLabel('Reklam hakkı hazırlanıyor…');
      const intent = sampleAd && !localTestReward ? undefined : await timeStage('rewarded_ad_intent', () => purpose === 'wheel' ? createWheelIntent({}) : purpose === 'chest' ? createChestIntent({}) : purpose === 'quiz' ? createQuizIntent({}) : createIntent({ listingGameId: listingGameId! }));
      createdNonce = intent?.nonce;
      const resumed = !!intent && 'resumed' in intent && intent.resumed && !localTestReward;
      if (!resumed) abandonedLoadRef.current = cancelPending;
      if (!mountedRef.current) {
        abandonedLoadRef.current?.(); abandonedLoadRef.current = null;
        return;
      }
      setNonce(createdNonce);
      if (resumed) {
        prepareTiming.current?.('success'); prepareTiming.current = null;
        setAdClosed(true); setPhaseLabel('Reklam onayı bekleniyor…'); return;
      }
      const productionUnit = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID;
      const adUnitId = sampleAd ? TestIds.REWARDED : productionUnit;
      if (!adUnitId) throw new Error('Bu sürümde reklam birimi yapılandırılmamış.');
      prepareTiming.current?.('success'); prepareTiming.current = null;
      loadTiming.current = startFlowTiming('rewarded_ad_load');
      setPhaseLabel('Reklam aranıyor…');
      const ad = RewardedAd.createForAdRequest(adUnitId, {
        requestNonPersonalizedAdsOnly: true,
        ...(intent && !sampleAd ? { serverSideVerificationOptions: { userId: intent.accountToken, customData: intent.nonce } } : {}),
      });
      let loadTimer: ReturnType<typeof setTimeout>;
      const fail = (error: unknown) => { cancelPending(); finish(friendlyAdError(error)); };
      const unsubLoaded = ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        clearTimeout(loadTimer);
        loadTiming.current?.('success'); loadTiming.current = null;
        if (!mountedRef.current) return;
        // show() may hand control to a native screen immediately. Preserve SSV
        // from this point, even if our React screen subsequently unmounts.
        abandonedLoadRef.current = null;
        setPhaseLabel('Reklam gösteriliyor…');
        void ad.show().catch(fail);
      });
      const unsubEarned = ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earnedRef.current = true; });
      const unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
        cleanupRef.current();
        setAdClosed(true);
        if (!earnedRef.current) { fail('Reklam tamamlanmadı; ödül hakkı kullanılmadı.'); return; }
        if (sampleAd) {
          if (localTestReward && createdNonce) {
            setPhaseLabel('Test ödülü ekleniyor…');
            void completeLocalTestReward({ nonce: createdNonce }).catch(error => finish(friendlyAdError(error)));
          } else finish('Test reklamı tamamlandı; gerçek ödül verilmedi.');
          return;
        }
        setPhaseLabel('Ödül doğrulanıyor…');

      });
      const unsubError = ad.addAdEventListener(AdEventType.ERROR, (error) => {
        fail(error);
      });
      cleanupRef.current = () => { clearTimeout(loadTimer); unsubLoaded(); unsubEarned(); unsubClosed(); unsubError(); };
      loadTimer = setTimeout(() => fail({ code: 'timeout' }), 30_000);
      ad.load();
    } catch (error) {
      cancelPending();
      finish(friendlyAdError(error));
    }
  };

  return (
    <Pressable accessibilityLabel={purpose === 'wheel' ? 'İkinci çark hakkı için reklam izle' : purpose === 'chest' ? 'Günlük ücretsiz Şehir Sandığı için reklam izle' : purpose === 'quiz' ? 'Beş soruluk ek tur için reklam izle' : '3 saat öne çıkarmak için reklam izle'} disabled={(purpose === 'promotion' && !listingGameId) || disabled || busy || !!nonce} onPress={start} style={style || [styles.button, ((purpose === 'promotion' && !listingGameId) || disabled || busy || !!nonce) && styles.disabled]}>
      {typeof children === 'function' ? children(busy || !!nonce, phaseLabel) : children || <Text style={styles.text}>{busy || nonce ? phaseLabel : purpose === 'wheel' ? 'Reklam İzle · İkinci Çark' : purpose === 'chest' ? 'Reklam İzle · Şehir Sandığı' : purpose === 'quiz' ? 'Reklam İzle · 5 Soru Daha' : 'Reklam İzle · 3 Saat Öne Çıkar'}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({ button: { minHeight: 52, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00698C' }, disabled: { backgroundColor: '#AEB9BE' }, text: { color: '#FFF', fontSize: 10, fontWeight: '900', textAlign: 'center' } });
