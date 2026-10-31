import { useKeyboardState } from 'react-native-keyboard-controller';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { useSafeRouter } from '@/lib/navigation';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useQuery } from 'convex/react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, radius, spacing } from '@/constants/theme';
import { useCompleteTutorialStepMutation, useMe, useSetTutorialModeMutation } from '@/hooks/api';
import { TUTORIAL_CHOICE, TUTORIAL_VERSION, tutorialStage } from '@/shared/tutorial';
import { useTutorialForm } from '@/store/tutorial';
import { GuideTargetRect, useGuideTargets } from './GuideTargets';

export function GuideOverlay() {
  const me = useMe();
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  const insets = useSafeAreaInsets();
  const router = useSafeRouter();
  const pathname = usePathname();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const targets = useGuideTargets();
  const completeStep = useCompleteTutorialStepMutation();
  const setTutorialMode = useSetTutorialModeMutation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [targetRect, setTargetRect] = useState<GuideTargetRect | null>(null);
  const form = useTutorialForm();
  const completed = new Set(me?.tutorialCompletedSteps ?? []);
  const eligible = Boolean(me && me.tutorialVersion === TUTORIAL_VERSION);
  const guided = eligible && completed.has(TUTORIAL_CHOICE.guided) && !completed.has(TUTORIAL_CHOICE.skipped);
  const context = useQuery(api.tutorial.context, guided && !completed.has('onboarding.publish') ? {} : 'skip');
  const inCreate = pathname === '/create';
  const stage = tutorialStage(completed, Boolean(context?.vehicleId), inCreate, form);
  const compact = ['waiting', 'vehicle', 'photos', 'publish'].includes(stage) && !expanded;
  const targetId = stage === 'sell' ? 'tab.create' : stage === 'vehicle' ? 'create.vehicle' : stage === 'photos' ? 'create.photos' : stage === 'price' ? 'create.price' : stage === 'publish' ? 'create.publish' : undefined;
  useEffect(() => { setExpanded(false); }, [stage, me?.id]);
  useEffect(() => {
    let active = true;
    setTargetRect(null);
    if (!guided || !targetId || compact) return;
    void (async () => {
      for (let i = 0; active && i < 8; i++) {
        const rect = await targets.revealAndMeasure(targetId).catch(() => null);
        if (rect && rect.y >= 60 && rect.width > 24) { if (active) setTargetRect(rect); return; }
        await new Promise(resolve => setTimeout(resolve, 160));
      }
    })();
    return () => { active = false; };
  }, [guided, targetId, compact, pathname, targets]);
  if (keyboardVisible || !eligible || completed.has(TUTORIAL_CHOICE.skipped) || completed.has('onboarding.publish')) return null;

  const save = async (fn: () => Promise<unknown>, after?: () => void) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); after?.(); }
    catch { setError('Rehber ilerlemesi kaydedilemedi. Tekrar deneyebilirsin.'); }
    finally { setBusy(false); }
  };
  const skip = () => void save(() => setTutorialMode({ mode: 'skipped' }));
  if (!guided) return <View style={[StyleSheet.absoluteFill, { zIndex: 1000 }]}><ModalScrollArea style={styles.choiceLayer}>
    <View style={[styles.scrim, StyleSheet.absoluteFill]} />
    <View style={styles.choiceCard}>
      <Text style={styles.choiceTitle}>Nasıl başlamak istersin?</Text>
      <Text style={styles.choiceBody}>Bütçene uygun bir araç bulmayı ve satın aldığın aracı satışa çıkarmayı adım adım öğren.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save(() => setTutorialMode({ mode: 'guided' }))} style={styles.primaryChoice}><Text style={styles.primaryChoiceText}>REHBERLE BAŞLA</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={skip} style={styles.secondaryChoice}><Text style={styles.secondaryChoiceText}>REHBERSİZ DEVAM ET</Text></Pressable>
      <Text style={styles.choiceHint}>Profil → Profili Düzenle bölümünden yeniden açabilirsin.</Text>
    </View>
  </ModalScrollArea></View>;
  if (!context) return null;
  const recommendation = context.recommendation;
  const copy = {
    welcome: ['Önce araç edin, sonra satışa çıkar', 'Bütçene uygun bir araç önereceğiz. İstersen onu alabilir, istersen pazardan başka bir araç seçebilirsin.'],
    market: ['İlk aracını seç', recommendation ? `${recommendation.title} · ${recommendation.price.toLocaleString('tr-TR')} ₺. Sistem pazarındaki bu araç bütçene uygun. Almadan önce ilanı incele; seçim senin.` : context.canBuy ? 'Şu anda bütçene uygun sistem önerisi yok. Pazardaki diğer ilanları inceleyebilirsin; rehber satın aldığında devam edecek.' : 'Garajında yeni araç için yer yok. Envanterini düzenledikten sonra pazarı inceleyebilirsin.'],
    waiting: ['Araç satın aldığında buradan devam edeceğiz', 'Önerilen aracı almak zorunda değilsin. Pazardan herhangi bir araç satın alıp envanterine geçtiğinde satış rehberi açılır.'],
    sell: ['Aracın hazır; istersen satışa çıkar', 'İlan Ver bölümünde envanterindeki aracı seçip fotoğraf ve satış fiyatını hazırlayabilirsin.'],
    vehicle: ['Satacağın aracı seç', 'Araç seç alanından envanterindeki satılabilir bir aracı seç. Seçiminden sonra fotoğraflara geçeceğiz.'],
    photos: ['Aracına fotoğraf ekle', 'Fotoğraf alanındaki 3D stüdyoyu açıp aracını istediğin açıdan çek. En az bir fotoğraf eklediğinde fiyat adımına geçeceğiz.'],
    price: ['Satış fiyatını belirle', 'Fiyatı kontrol et; başlangıçta aracın piyasa değeri yazılır. İstediğin tutarı belirleyip konum ve araç beyanlarını da kontrol et.'],
    publish: ['Hazır olduğunda ilanını yayımla', 'Fotoğrafların yüklenmesini bekle, bilgilerini kontrol et ve İlanı Yayınla düğmesine bas. Rehber, ilan gerçekten yayımlanınca tamamlanır.'],
    done: ['', ''],
  }[stage];
  const goMarket = () => void save(() => completeStep({ stepId: 'onboarding.market' }), () => { setExpanded(false); router.push('/listings'); });
  const action = () => {
    if (stage === 'welcome') void save(() => completeStep({ stepId: 'onboarding.welcome' }));
    else if (stage === 'market' && recommendation) void save(() => completeStep({ stepId: 'onboarding.market' }), () => router.push(`/listing/${recommendation.id}`));
    else if (stage === 'sell') void save(() => completeStep({ stepId: 'onboarding.sell' }), () => router.push('/create'));
    else if (stage === 'price') void save(() => completeStep({ stepId: 'onboarding.price' }));
    else if (stage === 'market') goMarket();
    else setExpanded(false);
  };
  if (compact) return <View pointerEvents="box-none" style={styles.guideLayer}>
    <View style={{ position: 'absolute', bottom: insets.bottom + (inCreate ? 185 : 105), left: 12, right: 12, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, padding: 10, flexDirection: 'row', alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Rehber açıklamasını aç" onPress={() => setExpanded(true)} style={{ flex: 1 }}><Text style={{ color: colors.ink, fontSize: 12 }}>{copy[0]} · Yardım</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Rehberi kapat" disabled={busy} onPress={skip} style={{ padding: 10 }}><Text>✕</Text></Pressable>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  </View>;
  const padded = targetRect ? { x: Math.max(6, targetRect.x - 6), y: Math.max(6, targetRect.y - 6), width: Math.min(screenWidth - 12, targetRect.width + 12), height: targetRect.height + 12 } : null;
  return <View pointerEvents="box-none" style={styles.guideLayer}>
    {padded ? <View pointerEvents="none" style={[styles.focusRing, { left: padded.x, top: padded.y, width: padded.width, height: padded.height }]} /> : null}
    <View style={[styles.guideCard, { maxHeight: Math.max(120, screenHeight - insets.top - insets.bottom - 140) }, padded && padded.y > screenHeight * 0.55 ? { top: insets.top + 80 } : { bottom: insets.bottom + 28 }]}>
      <ScrollView keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>ARAÇ AL · SATIŞA ÇIKAR</Text>
      <Text style={styles.title}>{copy[0]}</Text><Text style={styles.body}>{copy[1]}</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={stage === 'market' ? goMarket : skip} style={styles.skip}><Text style={styles.skipText}>{stage === 'market' ? 'BAŞKA ARAÇLARA BAK' : 'REHBERİ KAPAT'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={action} style={styles.next}><Text style={styles.nextText}>{stage === 'welcome' ? 'BAŞLAYALIM' : stage === 'market' ? (recommendation ? 'İLANI İNCELE' : 'PAZARA GİT') : stage === 'sell' ? 'İLAN VER’E GİT' : stage === 'price' ? 'ANLADIM' : 'DEVAM ET'}</Text></Pressable>
      </View>
      </ScrollView>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  choiceLayer: { zIndex: 1000, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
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
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  progress: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  targetBadge: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' },
  targetLabel: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: spacing.md },
  body: { color: colors.text, fontSize: 12, lineHeight: 18, marginTop: spacing.sm },
  error: { color: colors.danger, fontSize: 10, lineHeight: 15, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  skip: { flex: 1, flexBasis: 140, minWidth: 0, minHeight: 44, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  skipText: { color: colors.muted, fontSize: 9, fontWeight: '900' },
  next: { flex: 1, flexBasis: 140, minWidth: 0, minHeight: 44, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.primary },
  nextText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
});
