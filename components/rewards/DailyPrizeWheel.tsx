import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { RewardedPromotionButton } from '@/components/ads/RewardedPromotionButton';
import { colors, radius, spacing } from '@/constants/theme';
import { useSpinDailyWheel } from '@/hooks/api';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { notifyActionError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import { WHEEL_SPIN_DURATION_MS, WHEEL_SPIN_EASING, wheelPendingTargetDegrees } from '@/lib/wheelSpin';
import { useSettings } from '@/store/settings';

type Reward = { kind: 'cash' | 'xp'; amount: number; label: string; chancePercent: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  canSpin: boolean;
  rewards: Reward[];
  adRewards: Reward[];
  canAdSpin: boolean;
  adRewardIndex: number | null;
  pendingAdNonce: string | null;
  lastRewardIndex: number | null;
  nextSpinAt: number;
};

const SIZE = 282;
const CENTER = SIZE / 2;
const RADIUS = 122;
const SEGMENT_ANGLE = 360 / 8;
const WHEEL_COLORS = ['#FFFFFF', '#F2F2F2', '#FFFFFF', '#F2F2F2', '#FFFFFF', '#F2F2F2', '#FFFFFF', '#F2F2F2'];
const GRAND_PRIZE_INDEX = 5;

const polar = (angle: number, radius = RADIUS) => {
  const radians = (angle * Math.PI) / 180;
  return { x: CENTER + radius * Math.cos(radians), y: CENTER + radius * Math.sin(radians) };
};

const wedgePath = (index: number) => {
  const startAngle = -90 + index * SEGMENT_ANGLE;
  const endAngle = startAngle + SEGMENT_ANGLE;
  const start = polar(startAngle);
  const end = polar(endAngle);
  return `M ${CENTER} ${CENTER} L ${start.x} ${start.y} A ${RADIUS} ${RADIUS} 0 0 1 ${end.x} ${end.y} Z`;
};

const normalizeDegrees = (value: number) => ((value % 360) + 360) % 360;

const formatCountdown = (milliseconds: number) => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
};

export function WheelGlyph({ size = 25, color = '#111111' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx="12" cy="12" r="9" fill="none" stroke={color} strokeWidth="2" />
      <Circle cx="12" cy="12" r="2.2" fill={color} />
      <Path d="M12 3v7M12 14v7M3 12h7M14 12h7M5.64 5.64l4.95 4.95M13.41 13.41l4.95 4.95M18.36 5.64l-4.95 4.95M10.59 13.41l-4.95 4.95" stroke={color} strokeWidth="1.65" strokeLinecap="round" />
    </Svg>
  );
}

export function DailyPrizeWheel({ visible, onClose, canSpin, rewards, adRewards, canAdSpin, adRewardIndex, pendingAdNonce, lastRewardIndex, nextSpinAt }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const spin = useSpinDailyWheel();
  const now = useSecondNow();
  const reducedMotion = useReducedMotion();
  const soundEnabled = useSettings((state) => state.sound);
  const celebrationEnabled = useSettings((state) => state.celebration);
  const initialRotation = lastRewardIndex === null ? 0 : normalizeDegrees(337.5 - lastRewardIndex * SEGMENT_ANGLE);
  const rotation = useSharedValue(initialRotation);
  const resultGlow = useSharedValue(0);
  const currentRotation = useRef(initialRotation);
  const [busy, setBusy] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const [result, setResult] = useState<Reward | null>(lastRewardIndex === null ? null : rewards[lastRewardIndex] ?? null);
  const [showOdds, setShowOdds] = useState(false);
  const [mode, setMode] = useState<'free' | 'ad'>(adRewardIndex === null ? 'free' : 'ad');
  const [adMessage, setAdMessage] = useState('');
  const animatedAdIndex = useRef(adRewardIndex);
  const activeRewards = mode === 'ad' ? adRewards : rewards;
  const grandPrizeIndex = mode === 'ad' ? 7 : GRAND_PRIZE_INDEX;

  useEffect(() => {
    if (canSpin) {
      animatedAdIndex.current = null;
      setMode('free');
      setResult(null);
      setAdMessage('');
    }
  }, [canSpin]);

  useEffect(() => {
    if (mode !== 'ad' || adRewardIndex === null || animatedAdIndex.current === adRewardIndex) return;
    animatedAdIndex.current = adRewardIndex;
    setAdMessage('');
    setResult(null);
    animateToReward(adRewardIndex, adRewards[adRewardIndex]);
  }, [adRewardIndex, mode]);

  const changeMode = (nextMode: 'free' | 'ad') => {
    if (busy || adBusy || nextMode === mode) return;
    cancelAnimation(rotation);
    const index = nextMode === 'ad' ? adRewardIndex : lastRewardIndex;
    rotation.set(index === null ? 0 : normalizeDegrees(337.5 - index * SEGMENT_ANGLE));
    setResult(index === null ? null : (nextMode === 'ad' ? adRewards : rewards)[index] ?? null);
    setAdMessage('');
    setMode(nextMode);
  };

  const displayCountdown = useMemo(() => formatCountdown(nextSpinAt - now), [nextSpinAt, now]);
  const wheelStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: resultGlow.get(), transform: [{ scale: 0.94 + resultGlow.get() * 0.06 }] }));

  const revealResult = (reward: Reward) => {
    setBusy(false);
    setResult(reward);
    haptics.success();
    if (soundEnabled) sfx.wheelWin();
    if (celebrationEnabled) {
      resultGlow.set(withSequence(
        withTiming(1, { duration: 220, reduceMotion: ReduceMotion.System }),
        withTiming(0.18, { duration: 1_250, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }),
      ));
    }
  };

  const animateToReward = (rewardIndex: number, reward: Reward) => {
    // Ses hazırlığı görsel animasyonu asla bekletmemeli. Hazır değilse bu dönüş
    // sessiz oynar; sonraki dönüşlerde önceden yüklenmiş efektler kullanılır.
    void sfx.prepareWheel();
    // Sunucu cevabı beklenirken başlayan serbest dönüşü bulunduğu karede kes ve
    // aynı görsel konumdan kesin ödüle doğru devam et; ekranda sıçrama oluşmaz.
    cancelAnimation(rotation);
    const start = rotation.get();
    const landingDegrees = normalizeDegrees(337.5 - rewardIndex * SEGMENT_ANGLE);
    const currentNormalized = normalizeDegrees(start);
    const delta = normalizeDegrees(landingDegrees - currentNormalized);
    const target = start + 6 * 360 + delta;
    currentRotation.current = target;

    if (reducedMotion) {
      rotation.set(withTiming(target, { duration: 320, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Always }, (finished) => {
        if (finished) scheduleOnRN(revealResult, reward);
      }));
      return;
    }

    rotation.set(withSequence(
      withTiming(target + 5, { duration: WHEEL_SPIN_DURATION_MS, easing: Easing.bezier(...WHEEL_SPIN_EASING), reduceMotion: ReduceMotion.Never }),
      withTiming(target, { duration: 420, easing: Easing.out(Easing.back(2)), reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) scheduleOnRN(revealResult, reward);
      }),
    ));
  };

  const onSpin = async () => {
    if (busy || !canSpin) return;
    setBusy(true);
    setResult(null);
    void sfx.prepareWheel();
    // Ödül sunucuda belirlenmeye devam eder; bu hareket yalnızca bekleme
    // geri bildirimidir ve sonucu önceden ima etmez.
    const pendingStart = rotation.get();
    const pendingTarget = reducedMotion ? pendingStart + 45 : wheelPendingTargetDegrees(pendingStart);
    currentRotation.current = pendingTarget;
    rotation.set(withTiming(pendingTarget, {
      duration: reducedMotion ? 600 : 60_000,
      easing: reducedMotion ? Easing.out(Easing.quad) : Easing.linear,
      reduceMotion: reducedMotion ? ReduceMotion.Always : ReduceMotion.Never,
    }));
    try {
      const response = await spin({});
      animateToReward(response.rewardIndex, response.reward);
    } catch (error) {
      cancelAnimation(rotation);
      currentRotation.current = rotation.get();
      setBusy(false);
      haptics.error();
      notifyActionError('Çark çevrilemedi', error);
    }
  };

  const buttonDisabled = busy || !canSpin;
  const wheelScale = Math.min(1, Math.max(0.76, (windowWidth - spacing.lg * 4) / SIZE));
  const closeWheel = () => {
    setShowOdds(false);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={showOdds ? () => setShowOdds(false) : closeWheel}>
      <BlurView intensity={42} tint="dark" style={{ flex: 1 }}><ModalScrollArea style={styles.backdrop}>
        <Pressable accessibilityLabel="Çarkı kapat" onPress={closeWheel} style={StyleSheet.absoluteFill} />
        <View style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityLabel="Ödül olasılıklarını göster" hitSlop={10} onPress={() => setShowOdds(true)} style={styles.infoButton}>
            <AppIcon name="info" size={20} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={showOdds ? "Ödül olasılıklarını kapat" : "Çarkı kapat"} hitSlop={10} onPress={showOdds ? () => setShowOdds(false) : closeWheel} style={styles.closeButton}>
            <AppIcon name="close" size={20} color="#FFFFFF" />
          </Pressable>
      <View style={showOdds ? { display: 'none' } : undefined}><View style={styles.headingRow}>
        <View style={styles.headingIcon}><WheelGlyph /></View>
        <View style={styles.headingCopy}>
          <Text style={styles.eyebrow}>GÜNLÜK ŞANS ÇARKI</Text>
          <Text style={styles.title}>{mode === 'ad' ? 'Reklamlı ikinci hak' : canSpin ? 'Bugünkü ödülün hazır' : 'Bugünkü ücretsiz hak kullanıldı'}</Text>
        </View>
      </View>
      {!canSpin ? <View style={styles.modeRow}>
        <Pressable accessibilityRole="button" onPress={() => changeMode('free')} style={[styles.modeButton, mode === 'free' && styles.modeButtonActive]}><Text style={styles.modeText}>Ücretsiz çark</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => changeMode('ad')} style={[styles.modeButton, mode === 'ad' && styles.modeButtonActive]}><Text style={styles.modeText}>Reklamlı çark</Text></Pressable>
      </View> : null}

      <View style={[styles.wheelStage, { height: 306 * wheelScale }]}>
        <View style={[styles.wheelScaleLayer, { transform: [{ scale: wheelScale }] }]}>
          <Animated.View pointerEvents="none" style={[styles.winnerGlow, glowStyle]} />
          <View style={styles.pointerShadow} />
          <View style={styles.pointer} />
          <Animated.View style={[styles.wheel, wheelStyle]}>
            <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
              <Circle cx={CENTER} cy={CENTER} r={RADIUS + 9} fill="#090D10" stroke="#D79F00" strokeWidth={7} />
              {activeRewards.map((reward, index) => {
                const midAngle = -90 + index * SEGMENT_ANGLE + SEGMENT_ANGLE / 2;
                const labelPoint = polar(midAngle, 82);
                const grandPrize = index === grandPrizeIndex;
                return (
                  <G key={`${reward.kind}-${reward.amount}`}>
                    <Path d={wedgePath(index)} fill={grandPrize ? '#FFD21E' : WHEEL_COLORS[index]} stroke="#12171A" strokeWidth={1.5} />
                    <SvgText
                      x={labelPoint.x}
                      y={labelPoint.y + 3}
                      fill="#111111"
                      fontSize={grandPrize ? 12 : reward.kind === 'cash' ? 10.5 : 11}
                      fontWeight="900"
                      textAnchor="middle"
                      transform={`rotate(${midAngle + 90} ${labelPoint.x} ${labelPoint.y})`}
                    >
                      {reward.label}
                    </SvgText>
                  </G>
                );
              })}
              <Circle cx={CENTER} cy={CENTER} r={38} fill="#FFFFFF" stroke="#FFD21E" strokeWidth={5} />
            </Svg>
            <View pointerEvents="none" style={styles.logoCenter}>
              <Image source={require('../../assets/images/icon.png')} resizeMode="cover" style={styles.logoImage} />
            </View>
          </Animated.View>
        </View>
      </View>

      {result ? (
        <View style={styles.resultCard}>
          <Text style={styles.resultLabel}>{mode === 'ad' ? 'REKLAMLI ÖDÜL' : 'BUGÜN KAZANDIN'}</Text>
          <Text style={styles.resultValue}>{result.label}</Text>
          <Text style={styles.resultMeta}>Ödül hesabına eklendi</Text>
        </View>
      ) : null}

      {mode === 'free' ? <Pressable
        accessibilityRole="button"
        accessibilityLabel={canSpin ? 'Günlük şans çarkını çevir' : `Yeni çevirme hakkına ${displayCountdown}`}
        disabled={buttonDisabled}
        onPress={onSpin}
        style={[styles.spinButton, buttonDisabled && styles.spinButtonDisabled]}
      >
        <Text style={[styles.spinButtonText, buttonDisabled && styles.spinButtonTextDisabled]}>{busy ? 'ÇARK DÖNÜYOR…' : canSpin ? 'ÇARKI ÇEVİR' : `YENİ HAKKA ${displayCountdown}`}</Text>
      </Pressable> : canAdSpin ? <RewardedPromotionButton purpose="wheel" resumeNonce={pendingAdNonce ?? undefined} disabled={busy || adBusy} onBusyChange={setAdBusy} onMessage={(message) => setAdMessage(message)} style={[styles.spinButton, busy && styles.spinButtonDisabled]}>
        {(adBusy, label) => <Text style={styles.spinButtonText}>{adBusy ? label : 'REKLAM İZLE · İKİNCİ KEZ ÇEVİR'}</Text>}
      </RewardedPromotionButton> : <View style={[styles.spinButton, styles.spinButtonDisabled]}><Text style={styles.spinButtonTextDisabled}>BUGÜNKÜ REKLAMLI HAK KULLANILDI</Text></View>}
      {adMessage ? <Text style={styles.footnote}>{adMessage}</Text> : null}
      <Text style={styles.footnote}>{mode === 'ad' ? 'Günde bir reklamlı hak · Ödül yalnız XP · Oranlar bilgi düğmesinde' : canSpin ? 'Ödül oranları farklıdır · Günlük hak 00.00’da yenilenir.' : `Yeni ücretsiz hakka ${displayCountdown}`}</Text>

      </View>
      {showOdds ? (
        <View accessibilityViewIsModal style={styles.oddsPanel}>
          <View style={styles.oddsHeading}>
            <View style={styles.oddsIcon}><AppIcon name="info" size={21} color="#111820" /></View>
            <View style={styles.oddsHeadingCopy}>
              <Text style={styles.oddsEyebrow}>ŞEFFAF ÖDÜL ORANLARI</Text>
              <Text style={styles.oddsTitle}>Çarkta ne çıkabilir?</Text>
            </View>
          </View>
          <Text style={styles.oddsDescription}>Her dönüş sunucuda rastgele belirlenir. Büyük ödüller daha nadirdir.</Text>
          <View style={styles.oddsList}>
            {activeRewards.map((reward, index) => (
              <View key={`${reward.kind}-${reward.amount}`} style={[styles.oddsRow, index === grandPrizeIndex && styles.grandPrizeOddsRow]}>
                <View style={styles.oddsRewardCopy}>
                  <Text style={[styles.oddsReward, index === grandPrizeIndex && styles.grandPrizeOddsText]}>{reward.label}</Text>
                  {index === grandPrizeIndex ? <Text style={styles.rareLabel}>BÜYÜK ÖDÜL</Text> : null}
                </View>
                <Text style={[styles.oddsPercent, index === grandPrizeIndex && styles.grandPrizeOddsText]}>%{reward.chancePercent}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.oddsTotal}>Toplam olasılık: %100</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Ödül olasılıklarını kapat" onPress={() => setShowOdds(false)} style={styles.oddsCloseButton}>
            <Text style={styles.oddsCloseText}>ANLADIM</Text>
          </Pressable>
        </View>
      ) : null}
        </View>
      </ModalScrollArea></BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: '#00000066' },
  card: { width: '100%', maxWidth: 390, padding: spacing.lg, overflow: 'hidden', borderRadius: 22, borderWidth: 1, borderColor: '#43545D', backgroundColor: '#07131B', boxShadow: '0 18px 54px rgba(0,0,0,0.55)' },
  closeButton: { position: 'absolute', zIndex: 8, right: 12, top: 12, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF18' },
  infoButton: { position: 'absolute', zIndex: 8, right: 56, top: 12, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF18' },
  headingRow: { flexDirection: 'row', alignItems: 'center' },
  headingIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: colors.primary },
  headingCopy: { flex: 1, marginLeft: spacing.sm, marginRight: 86 },
  eyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1.1 },
  title: { color: colors.surface, fontSize: 15, fontWeight: '900', marginTop: 3 },
  wheelStage: { height: 306, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  modeRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  modeButton: { flex: 1, paddingVertical: 9, alignItems: 'center', borderWidth: 1, borderColor: '#43545D', borderRadius: radius.sm },
  modeButtonActive: { borderColor: colors.primary, backgroundColor: '#2A260F' },
  modeText: { color: '#EEF4F7', fontSize: 10, fontWeight: '800' },
  wheelScaleLayer: { width: SIZE, height: 306, alignItems: 'center', justifyContent: 'center' },
  wheel: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  logoCenter: { position: 'absolute', width: 62, height: 62, borderRadius: 31, overflow: 'hidden', borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#FFFFFF' },
  logoImage: { width: '100%', height: '100%' },
  pointer: { position: 'absolute', zIndex: 4, top: 3, width: 0, height: 0, borderLeftWidth: 16, borderRightWidth: 16, borderTopWidth: 31, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#FFCF18' },
  pointerShadow: { position: 'absolute', zIndex: 3, top: 5, width: 0, height: 0, borderLeftWidth: 19, borderRightWidth: 19, borderTopWidth: 36, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#000000' },
  winnerGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: '#FFD21E55', shadowColor: '#FFD21E', shadowOpacity: 1, shadowRadius: 28, elevation: 18 },
  resultCard: { alignItems: 'center', marginTop: -4, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: '#B48B17', backgroundColor: '#15252E' },
  resultLabel: { color: '#9EB1BC', fontSize: 7, fontWeight: '900', letterSpacing: 1 },
  resultValue: { color: colors.primary, fontSize: 24, fontWeight: '900', marginTop: 3 },
  resultMeta: { color: '#D2DDE2', fontSize: 8, marginTop: 2 },
  spinButton: { height: 52, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, borderRadius: radius.md, backgroundColor: colors.primary },
  spinButtonDisabled: { borderWidth: 1, borderColor: '#40515B', backgroundColor: '#1A2A33' },
  spinButtonText: { color: '#111820', fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  spinButtonTextDisabled: { color: '#E9F1F5' },
  footnote: { color: '#91A4AF', fontSize: 8, lineHeight: 13, textAlign: 'center', marginTop: spacing.sm },
  oddsPanel: { paddingTop: 44, backgroundColor: '#07131B' },
  oddsHeading: { flexDirection: 'row', alignItems: 'center', paddingRight: 44 },
  oddsIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  oddsHeadingCopy: { flex: 1, marginLeft: spacing.sm },
  oddsEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1.1 },
  oddsTitle: { color: colors.surface, fontSize: 18, fontWeight: '900', marginTop: 3 },
  oddsDescription: { color: '#B9C8D0', fontSize: 10, lineHeight: 15, marginTop: spacing.md },
  oddsList: { gap: 4, marginTop: spacing.sm },
  oddsRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: '#334550', backgroundColor: '#10212A' },
  grandPrizeOddsRow: { borderColor: '#D8A900', backgroundColor: '#2A260F' },
  oddsRewardCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  oddsReward: { color: '#EEF4F7', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rareLabel: { color: colors.primary, fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
  oddsPercent: { color: '#EEF4F7', fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  grandPrizeOddsText: { color: colors.primary },
  oddsTotal: { color: '#91A4AF', fontSize: 8, textAlign: 'center', marginTop: spacing.sm },
  oddsCloseButton: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary },
  oddsCloseText: { color: '#111820', fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
});
