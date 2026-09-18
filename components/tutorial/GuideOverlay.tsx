import { useSafeRouter } from '@/lib/navigation';
import { usePathname } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, radius, spacing } from '@/constants/theme';
import { useCompleteTutorialStepMutation, useMe, useSetTutorialModeMutation } from '@/hooks/api';
import { CORE_TUTORIAL_STEP_IDS, TUTORIAL_CHOICE, TUTORIAL_VERSION } from '@/shared/tutorial';
import { GuideTargetRect, useGuideTargets } from './GuideTargets';

type TutorialMode = 'guided' | 'skipped';
type GuideStep = {
  id: (typeof CORE_TUTORIAL_STEP_IDS)[number];
  title: string;
  body: string;
  targetLabel: string;
  targetId?: string;
  route?: string;
};

const CORE_STEPS: GuideStep[] = [
  {
    id: 'onboarding.welcome',
    title: 'Sarı Araba’ya hoş geldin',
    body: 'Kısa rehberde araç bulmayı, ilanları karşılaştırmayı ve kendi aracını satışa çıkarmayı göreceksin.',
    targetLabel: 'OYUNUN AMACI',
  },
  {
    id: 'onboarding.market',
    title: 'Piyasaya göz at',
    body: 'İlanlar bölümünde araçları inceleyebilir, filtreleyebilir ve fırsatları karşılaştırabilirsin.',
    targetLabel: 'İLANLAR',
    targetId: 'tab.listings',
    route: '/listings',
  },
  {
    id: 'onboarding.compare',
    title: 'Bir ilanı incele',
    body: 'Bir ilan kartını açarak araç bilgilerini, ekspertizi ve teklif seçeneklerini görebilirsin.',
    targetLabel: 'İLAN SONUÇLARI',
    targetId: 'listings.results',
  },
  {
    id: 'onboarding.sell',
    title: 'Kendi aracını satışa çıkar',
    body: 'İlan Ver bölümünden envanterindeki aracı seçip fotoğraflarını ve fiyatını ekleyebilirsin.',
    targetLabel: 'İLAN VER',
    targetId: 'tab.create',
    route: '/create',
  },
];

export function GuideOverlay() {
  const me = useMe();
  const router = useSafeRouter();
  const pathname = usePathname();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const targets = useGuideTargets();
  const completeStep = useCompleteTutorialStepMutation();
  const setTutorialMode = useSetTutorialModeMutation();
  const serverCompleted = me?.tutorialCompletedSteps ?? [];
  const serverCompletedKey = serverCompleted.join('|');
  const [sessionMode, setSessionMode] = useState<TutorialMode | null>(null);
  const [sessionDismissed, setSessionDismissed] = useState(false);
  const [localCompleted, setLocalCompleted] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const [targetRect, setTargetRect] = useState<GuideTargetRect | null>(null);

  useEffect(() => {
    // Profil ayarından rehber yeniden başlatıldığında bu oturumdaki iyimser
    // durumu da temizle; seçim ekranı anında yeniden gösterilsin.
    if (me?.tutorialVersion === TUTORIAL_VERSION && serverCompletedKey === '') {
      setSessionMode(null);
      setSessionDismissed(false);
      setLocalCompleted(new Set());
      setError('');
    }
  }, [me?.tutorialVersion, serverCompletedKey]);

  const completed = useMemo(() => new Set([...serverCompleted, ...localCompleted]), [serverCompletedKey, localCompleted]);
  const serverMode: TutorialMode | null = completed.has(TUTORIAL_CHOICE.skipped)
    ? 'skipped'
    : completed.has(TUTORIAL_CHOICE.guided)
      ? 'guided'
      : null;
  const mode = sessionMode ?? serverMode;
  const step = mode === 'guided' ? CORE_STEPS.find((item) => !completed.has(item.id)) : undefined;
  const index = step ? CORE_STEPS.findIndex((item) => item.id === step.id) : -1;

  useEffect(() => {
    let active = true;
    setTargetRect(null);
    if (!step?.targetId) return () => { active = false; };
    const reveal = async () => {
      for (let attempt = 0; active && attempt < 8; attempt += 1) {
        const rect = await targets.revealAndMeasure(step.targetId).catch(() => null);
        if (rect && rect.height >= 18 && rect.width >= 24 && rect.y >= 60) {
          if (active) setTargetRect(rect);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
    };
    const timer = setTimeout(() => { void reveal(); }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [pathname, step?.id, step?.targetId, targets]);

  if (!me || me.tutorialVersion !== TUTORIAL_VERSION || sessionDismissed || mode === 'skipped') return null;

  const chooseMode = (nextMode: TutorialMode) => {
    setError('');
    setSessionMode(nextMode);
    if (nextMode === 'skipped') setSessionDismissed(true);
    // Görsel katman ağ cevabını beklemez. Kayıt başarısız olsa bile uygulama
    // kullanılabilir kalır; rehber hiçbir zaman dokunmaları kilitlemez.
    void setTutorialMode({ mode: nextMode }).catch(() => {
      if (nextMode === 'guided') setError('Rehber tercihi kaydedilemedi; bu oturumda devam edebilirsin.');
    });
  };

  if (!mode) {
    return (
      <View style={styles.choiceLayer}>
        <View style={[styles.scrim, StyleSheet.absoluteFill]} />
        <View style={styles.choiceCard}>
          <Text style={styles.eyebrow}>SARI ARABA</Text>
          <Text style={styles.choiceTitle}>Nasıl başlamak istersin?</Text>
          <Text style={styles.choiceBody}>Dört adımlık kısa rehberi izleyebilir veya oyunu doğrudan keşfetmeye başlayabilirsin.</Text>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => chooseMode('guided')} style={styles.primaryChoice}>
            <Text style={styles.primaryChoiceText}>KISA REHBERLE BAŞLA</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => chooseMode('skipped')} style={styles.secondaryChoice}>
            <Text style={styles.secondaryChoiceText}>REHBERSİZ DEVAM ET</Text>
          </Pressable>
          <Text style={styles.choiceHint}>Daha sonra Profil → Profili Düzenle bölümünden yeniden açabilirsin.</Text>
        </View>
      </View>
    );
  }

  if (!step) return null;

  const advance = () => {
    const isLast = index === CORE_STEPS.length - 1;
    setError('');
    setLocalCompleted((current) => new Set(current).add(step.id));
    if (isLast) setSessionDismissed(true);
    if (step.route) router.push(step.route as never);
    void completeStep({ stepId: step.id }).catch(() => {
      if (!isLast) setError('Adım kaydedilemedi; rehbere devam edebilirsin.');
    });
  };

  const skip = () => {
    setSessionDismissed(true);
    setSessionMode('skipped');
    void setTutorialMode({ mode: 'skipped' }).catch(() => undefined);
  };

  const padded = targetRect ? {
    x: Math.max(6, targetRect.x - 6),
    y: Math.max(6, targetRect.y - 6),
    width: Math.min(screenWidth - 12, targetRect.width + 12),
    height: targetRect.height + 12,
  } : null;
  const cardAtTop = Boolean(padded && padded.y > screenHeight * 0.55);

  return (
    <View pointerEvents="box-none" style={styles.guideLayer}>
      {padded ? (
        <>
          <View pointerEvents="none" style={[styles.scrim, { left: 0, top: 0, right: 0, height: padded.y }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: 0, top: padded.y, width: padded.x, height: padded.height }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: padded.x + padded.width, right: 0, top: padded.y, height: padded.height }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: 0, right: 0, top: padded.y + padded.height, bottom: 0 }]} />
          <View pointerEvents="none" style={[styles.focusRing, { left: padded.x, top: padded.y, width: padded.width, height: padded.height }]} />
        </>
      ) : <View pointerEvents="none" style={[styles.scrim, StyleSheet.absoluteFill]} />}
      <View style={[styles.guideCard, cardAtTop ? styles.cardTop : styles.cardBottom]}>
        <View style={styles.progressRow}>
          <Text style={styles.eyebrow}>KISA REHBER</Text>
          <Text style={styles.progress}>{index + 1}/{CORE_STEPS.length}</Text>
        </View>
        <View style={styles.targetBadge}><Text style={styles.targetLabel}>◎ {step.targetLabel}</Text></View>
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.body}>{step.body}</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={skip} style={styles.skip}>
            <Text style={styles.skipText}>REHBERİ KAPAT</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={advance} style={styles.next}>
            <Text style={styles.nextText}>{index === CORE_STEPS.length - 1 ? 'BİTİR' : 'İLERİ'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  choiceLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  guideLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000 },
  scrim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.76)' },
  focusRing: { position: 'absolute', borderWidth: 3, borderRadius: 10, borderColor: colors.primary, backgroundColor: 'transparent' },
  choiceCard: { width: '100%', maxWidth: 440, padding: spacing.xl, borderRadius: radius.lg, borderTopWidth: 4, borderTopColor: colors.primary, backgroundColor: colors.surface },
  choiceTitle: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: spacing.md },
  choiceBody: { color: colors.text, fontSize: 13, lineHeight: 20, marginTop: spacing.sm, marginBottom: spacing.lg },
  primaryChoice: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  primaryChoiceText: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  secondaryChoice: { minHeight: 50, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  secondaryChoiceText: { color: colors.text, fontSize: 11, fontWeight: '900' },
  choiceHint: { color: colors.subtle, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: spacing.md },
  guideCard: { position: 'absolute', left: spacing.lg, right: spacing.lg, padding: spacing.xl, borderRadius: radius.lg, borderTopWidth: 4, borderTopColor: colors.primary, backgroundColor: colors.surface },
  cardTop: { top: 42 },
  cardBottom: { bottom: 28 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  progress: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  targetBadge: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' },
  targetLabel: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: spacing.md },
  body: { color: colors.text, fontSize: 12, lineHeight: 18, marginTop: spacing.sm },
  error: { color: colors.danger, fontSize: 10, lineHeight: 15, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  skip: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  skipText: { color: colors.muted, fontSize: 9, fontWeight: '900' },
  next: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.primary },
  nextText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
});
