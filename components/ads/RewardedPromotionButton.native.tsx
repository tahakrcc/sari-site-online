import { useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState, ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import mobileAds, { AdEventType, AdsConsent, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { api } from '@/convex/_generated/api';

type Props = { listingGameId?: string; disabled?: boolean; onMessage: (message: string, success?: boolean) => void; style?: any; children?: ReactNode | ((busy: boolean) => ReactNode) };

export function RewardedPromotionButton({ listingGameId, disabled, onMessage, style, children }: Props) {
  const createIntent = useMutation(api.ads.createRewardIntent);
  const cancelIntent = useMutation(api.ads.cancelRewardIntent);
  const [nonce, setNonce] = useState<string>();
  const [pollNow, setPollNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const earnedRef = useRef(false);
  const intentStatus = useQuery(api.ads.intentStatus, nonce ? { nonce, refreshKey: Math.floor(pollNow / 2_000) } : 'skip');

  useEffect(() => {
    if (!nonce) return;
    const timer = setInterval(() => setPollNow(Date.now()), 2_000);
    return () => clearInterval(timer);
  }, [nonce]);

  useEffect(() => {
    if (intentStatus?.state === 'completed') {
      setBusy(false); setNonce(undefined); onMessage('İlanınız 3 saatliğine öne çıkarıldı.', true);
    } else if (intentStatus?.state === 'expired') {
      setBusy(false); setNonce(undefined); onMessage('Reklam doğrulaması zamanında ulaşmadı. Bakiyeniz veya hakkınız etkilenmedi.');
    }
  }, [intentStatus?.state, onMessage]);

  const start = async () => {
    if (!listingGameId || busy || disabled) return;
    let createdNonce: string | undefined;
    setBusy(true); earnedRef.current = false; onMessage('Reklam hazırlanıyor…');
    try {
      const { nonce: nextNonce, accountToken } = await createIntent({ listingGameId });
      createdNonce = nextNonce;
      setNonce(nextNonce);
      await AdsConsent.gatherConsent({ tagForUnderAgeOfConsent: false });
      await mobileAds().initialize();
      const productionUnit = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID;
      const adUnitId = __DEV__ ? TestIds.REWARDED : productionUnit;
      if (!adUnitId) throw new Error('Bu sürümde reklam birimi yapılandırılmamış.');
      const ad = RewardedAd.createForAdRequest(adUnitId, {
        requestNonPersonalizedAdsOnly: true,
        serverSideVerificationOptions: { userId: accountToken, customData: nextNonce },
      });
      const unsubLoaded = ad.addAdEventListener(RewardedAdEventType.LOADED, () => ad.show());
      const unsubEarned = ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earnedRef.current = true; onMessage('Reklam izlendi; sunucu doğrulaması bekleniyor…'); });
      const unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
        unsubLoaded(); unsubEarned(); unsubClosed(); unsubError();
        if (!earnedRef.current) { void cancelIntent({ nonce: nextNonce }); setBusy(false); setNonce(undefined); onMessage('Reklam tamamlanmadı; öne çıkarma hakkı kullanılmadı.'); }
      });
      const unsubError = ad.addAdEventListener(AdEventType.ERROR, (error) => {
        unsubLoaded(); unsubEarned(); unsubClosed(); unsubError(); void cancelIntent({ nonce: nextNonce }); setBusy(false); setNonce(undefined); onMessage(error.message || 'Reklam yüklenemedi.');
      });
      ad.load();
    } catch (error) {
      if (createdNonce) void cancelIntent({ nonce: createdNonce });
      setBusy(false); setNonce(undefined); onMessage(error instanceof Error ? error.message : 'Reklam başlatılamadı.');
    }
  };

  return (
    <Pressable accessibilityLabel="3 saat öne çıkarmak için reklam izle" disabled={!listingGameId || disabled || busy} onPress={start} style={style || [styles.button, (!listingGameId || disabled || busy) && styles.disabled]}>
      {typeof children === 'function' ? children(busy) : children || <Text style={styles.text}>{busy ? 'Reklam doğrulanıyor…' : 'Reklam İzle · 3 Saat Öne Çıkar'}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({ button: { minHeight: 52, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00698C' }, disabled: { backgroundColor: '#AEB9BE' }, text: { color: '#FFF', fontSize: 10, fontWeight: '900', textAlign: 'center' } });
