import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useSafeRouter } from '@/lib/navigation';
import { type Href } from 'expo-router';
import { errorMessage } from '@/lib/errors';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { TK_TOKENS_PER_SEAL } from '@/shared/tkSealExchange';
import { SealExchangeModal } from '@/components/tk/SealExchangeModal';

const coin = require('@/assets/images/currencies/tk-token.png');
const seal = require('@/assets/images/currencies/tk-weekly-seal.png');

export function WeeklyBrandHunt() {
  const router = useSafeRouter();
  const now = useMinuteNow();
  const data = useQuery(api.weeklyBrandMissions.status, { refreshKey: now });
  const ensure = useMutation(api.weeklyBrandMissions.ensureCurrentWeek);
  const claim = useMutation(api.weeklyBrandMissions.claim);
  const [busy, setBusy] = useState<string | null>(null);
  const [exchangeVisible, setExchangeVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const flight = useRef(new Animated.Value(0)).current;
  const ensuredWeek = useRef<number | null>(null);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!data?.enabled || ensuredWeek.current === data.weekKey) return;
    ensuredWeek.current = data.weekKey;
    void ensure({}).then(result => {
      if (result.retroTokens > 0) Alert.alert('Geçen haftanın ödülleri', `+${result.retroTokens} TK Jetonu cüzdanına eklendi.`);
    }).catch(() => { ensuredWeek.current = null; });
  }, [data?.enabled, data?.weekKey, ensure]);

  if (!data) return null;
  const claimedCount = data.missions.filter(mission => mission.claimed).length;
  const collect = async (brand: string) => {
    if (busy) return;
    setBusy(brand);
    try {
      const reward = await claim({ brand });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (!reduceMotion) {
        flight.setValue(0);
        Animated.sequence([
          Animated.timing(flight, { toValue: 1, duration: 700, useNativeDriver: true }),
          Animated.timing(flight, { toValue: 0, duration: 1, useNativeDriver: true }),
        ]).start();
      }
      Alert.alert('TK Jetonu kazandın', `+${reward.tokens + reward.bonus} TK${reward.seal ? ' · Haftalık mühür açıldı!' : ''}`);
    } catch (error) {
      Alert.alert('Ödül alınamadı', errorMessage(error, 'Lütfen tekrar dene.'));
    } finally { setBusy(null); }
  };
  return <View style={styles.shell}>
    <View style={styles.head}>
      <View><Text style={styles.eyebrow}>MARKA AVI · {Math.max(0, Math.ceil((data.endsAt - now) / 86_400_000))} GÜN KALDI</Text><Text style={styles.title}>4 marka, 4 hedef</Text></View>
      <Pressable accessibilityLabel="TK Jetonu mağazasını aç" onPress={() => router.push('/tk-shop' as Href)} style={styles.wallet}>
        <Image source={coin} style={styles.coin} /><Text style={styles.balance}>{data.balance} ›</Text>
      </Pressable>
    </View>
    {data.available ? data.missions.map(mission => {
      const ready = mission.progress >= mission.target && !mission.claimed;
      return <View key={mission.brand} style={[styles.mission, ready && styles.missionReady]}>
        <View style={styles.missionCopy}>
          <Text style={styles.brand}>{mission.brand}{ready ? ' · ÖDÜL HAZIR' : ''}</Text>
          <Text style={styles.progress}>{mission.progress}/{mission.target} araç · +{mission.reward} TK</Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, mission.progress / mission.target * 100)}%` as `${number}%` }]} /></View>
        </View>
        <Pressable accessibilityRole="button"
          accessibilityLabel={mission.claimed ? `${mission.brand} ödülü alındı` : ready ? `${mission.brand} ödülünü al` : `${mission.brand} araç ilanlarını bul`}
          disabled={mission.claimed || !!busy}
          onPress={ready ? () => void collect(mission.brand) : () => router.push({ pathname: '/search', params: { q: mission.brand } })}
          style={[styles.action, !ready && !mission.claimed && styles.actionFind, mission.claimed && styles.actionDisabled]}>
          <Text style={styles.actionText}>{mission.claimed ? 'ALINDI' : ready ? 'TOPLA' : 'ARAÇ BUL'}</Text>
        </Pressable>
      </View>;
    }) : <Text style={styles.empty}>{data.enabled ? 'Bu haftanın marka görevleri hazırlanıyor.' : 'TK Jetonu etkinliği şu anda kapalı.'}</Text>}
    <View style={styles.sealReward}>
      <View accessibilityLabel={`Haftalık mühür. ${Math.min(claimedCount, 3)}/3 marka ödülü toplandı. Toplam ${data.seals} mühür.`} style={styles.sealMain}>
      <View style={styles.sealArt}><Image source={seal} style={styles.sealImage} resizeMode="contain" /></View>
      <View style={styles.sealCopy}>
        <Text style={styles.sealEyebrow}>HAFTALIK ÖDÜL</Text>
        <Text style={styles.sealTitle}>Mühür kazan</Text>
        <Text style={styles.sealHint}>{data.bonusClaimed ? 'Bu haftanın mührü kazanıldı' : '3 marka ödülü topla · bonus TK kazan'}</Text>
        <View style={styles.sealTrack}><View style={[styles.sealFill, { width: `${Math.min(100, claimedCount / 3 * 100)}%` as `${number}%` }]} /></View>
      </View>
      <View style={styles.sealCount}><Text style={styles.sealCountValue}>{data.seals}</Text><Text style={styles.sealCountLabel}>MÜHÜR</Text></View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Mühür sayısı seçerek TK Jetonuna çevir. Bir mühür ${TK_TOKENS_PER_SEAL} jeton.`} accessibilityState={{ disabled: data.seals < 1 || !!busy }}
        disabled={data.seals < 1 || !!busy} onPress={() => setExchangeVisible(true)} style={[styles.exchangeButton, (data.seals < 1 || !!busy) && styles.exchangeDisabled]}>
        <Text style={styles.exchangeText}>MÜHÜRLERİ JETONA ÇEVİR</Text><Text style={styles.exchangeArrow}>›</Text>
      </Pressable>
    </View>
    <SealExchangeModal visible={exchangeVisible} seals={data.seals} balance={data.balance} onClose={() => setExchangeVisible(false)} />
    <Animated.Image source={coin} style={[styles.flyingCoin, {
      opacity: flight.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateY: flight.interpolate({ inputRange: [0, 1], outputRange: [0, -150] }) },
        { translateX: flight.interpolate({ inputRange: [0, 1], outputRange: [0, 110] }) },
        { scale: flight.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.7, 1.3, 0.5] }) }],
    }]} />
  </View>;
}

const styles = StyleSheet.create({
  shell: { padding: 15, borderRadius: 12, backgroundColor: '#112925', marginBottom: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  eyebrow: { color: '#D6AD55', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#FFF4D6', fontSize: 18, fontWeight: '900', marginTop: 3 },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#243B34', paddingRight: 10, borderRadius: 18 },
  coin: { width: 32, height: 32 }, balance: { color: '#FFDE8C', fontWeight: '900', fontSize: 12 },
  mission: { backgroundColor: '#F7F0DE', borderRadius: 8, padding: 10, marginBottom: 7, flexDirection: 'row', alignItems: 'center', gap: 12 },
  missionReady: { backgroundColor: '#FFF5C9', borderWidth: 2, borderColor: '#E4AD22' },
  missionCopy: { flex: 1 }, brand: { color: '#223B35', fontSize: 14, fontWeight: '900' },
  progress: { color: '#68746E', fontSize: 11, marginTop: 2 },
  track: { height: 5, borderRadius: 3, backgroundColor: '#DDD3B9', marginTop: 7, overflow: 'hidden' },
  fill: { height: 5, backgroundColor: '#D9A82F' },
  action: { minWidth: 75, padding: 9, alignItems: 'center', borderRadius: 5, backgroundColor: '#C88D18' },
  actionFind: { backgroundColor: '#276988' },
  actionDisabled: { backgroundColor: '#8B9189' }, actionText: { color: 'white', fontSize: 10, fontWeight: '900' },
  sealReward: { marginTop: 8, padding: 8, borderWidth: 2, borderColor: '#DBB34C', borderRadius: 9, backgroundColor: '#F9EDCE' },
  sealMain: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 77 },
  sealArt: { width: 67, height: 70, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#E8D8A8' },
  sealImage: { width: 67, height: 67 },
  sealCopy: { flex: 1, minWidth: 0 },
  sealEyebrow: { color: '#9F6C13', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  sealTitle: { color: '#163A2F', fontSize: 15, fontWeight: '900', marginTop: 2 },
  sealHint: { color: '#586A5B', fontSize: 9, marginTop: 2 },
  sealTrack: { height: 5, borderRadius: 3, backgroundColor: '#D8CBA7', marginTop: 7, overflow: 'hidden' },
  sealFill: { height: 5, backgroundColor: '#0F7051' },
  sealCount: { minWidth: 38, alignItems: 'center', paddingLeft: 5, borderLeftWidth: 1, borderLeftColor: '#D5BC79' },
  sealCountValue: { color: '#144A3C', fontSize: 20, fontWeight: '900' },
  sealCountLabel: { color: '#8C661F', fontSize: 7, fontWeight: '900' },
  exchangeButton: { minHeight: 39, marginTop: 7, borderTopWidth: 1, borderTopColor: '#D5BC79', paddingHorizontal: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  exchangeDisabled: { opacity: 0.45 },
  exchangeText: { color: '#12583F', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  exchangeArrow: { color: '#12583F', fontSize: 22, fontWeight: '800' },
  empty: { color: '#C9DDCF', marginVertical: 12 },
  flyingCoin: { position: 'absolute', bottom: 25, left: 30, width: 44, height: 44 },
});
