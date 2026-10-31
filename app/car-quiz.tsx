import { scheduleModelPrefetch } from '@/lib/modelPrefetch';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { RewardedPromotionButton } from '@/components/ads/RewardedPromotionButton';
import { CarQuizQuestion } from '@/components/quiz/CarQuizQuestion';
import { useIsFocused } from '@/hooks/useIsFocused';
import { useScreenNow } from '@/hooks/useScreenNow';
import { useSafeRouter } from '@/lib/navigation';
import { errorMessage } from '@/lib/errors';
import { colors, radius } from '@/constants/theme';

type Feedback = { correct: boolean; questionIndex: number };
export default function CarQuizScreen() {
  const router = useSafeRouter(), focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [adBusy, setAdBusy] = useState(false);
  const active = focused && foreground;
  const clock = useScreenNow(60_000, active);
  const now = Math.floor(clock / 60_000) * 60_000;
  const status = useQuery(api.carQuiz.status, active ? { now } : 'skip');
  const [chosenSession, setChosenSession] = useState<Id<'carQuizSessions'> | null>(null);
  const sessionId = chosenSession ?? status?.activeSessionId ?? status?.latestSessionId;
  const start = useMutation(api.carQuiz.start), answer = useMutation(api.carQuiz.answer);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [refreshNow, setRefreshNow] = useState(0);
  const [answered, setAnswered] = useState<{ sessionId: string; index: number } | null>(null);
  const session = useQuery(api.carQuiz.session, active && sessionId ? { sessionId, now: Math.max(now, refreshNow) } : 'skip');
  const [readyQuestion, setReadyQuestion] = useState<string | null>(null);
  const questionKey = `${sessionId}:${session?.question?.index}`;
  useEffect(() => {
    if (!active || adBusy || readyQuestion !== questionKey || !session?.nextModelUrl) return;
    return scheduleModelPrefetch(session.nextModelUrl);
  }, [active, adBusy, readyQuestion, questionKey, session?.nextModelUrl]);
  const scroll = useRef<ScrollView>(null);
  const awaitingQuestion = answered !== null && answered.sessionId === sessionId && session?.status === 'active'
    && (!session.question || session.question.index <= answered.index);
  const refreshQuestion = () => setRefreshNow(previous => Math.max(Date.now(), previous + 1));
  const pending = useRef(false), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => { mounted.current = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (active && session?.question) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [active, sessionId, session?.question?.index]);
  const run = async (operation: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setMessage('');
    try { await operation(); } catch (reason) { if (mounted.current) setMessage(errorMessage(reason, 'İşlem tamamlanamadı. Tekrar deneyebilirsin.')); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  };
  const begin = () => run(async () => {
    const next = await start({});
    if (mounted.current) { setChosenSession(next.sessionId); setFeedback(null); setAnswered(null); }
  });
  const choose = (optionIndex: number) => {
    if (!session?.question || !sessionId || feedback || awaitingQuestion) return;
    const questionIndex = session.question.index;
    void run(async () => {
      const result = await answer({ sessionId, questionIndex, optionIndex });
      if (mounted.current) { setAnswered({ sessionId, index: questionIndex }); setFeedback({ correct: result.correct, questionIndex }); }
    });
  };
  useEffect(() => {
    if (!feedback || !active) return;
    const timer = setTimeout(() => setFeedback(null), 800);
    return () => clearTimeout(timer);
  }, [feedback, active]);
  const inProgress = session?.status === 'active';
  const canStart = status && (status.activeSessionId || status.unlockedRuns > status.runsStarted);
  const canWatch = status?.ready && !status.activeSessionId && status.runsStarted >= 1 && status.runsStarted === status.unlockedRuns && status.unlockedRuns < 3;
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Aracı Bil" compact onBack={() => router.back()} />
    <ScrollView ref={scroll} contentContainerStyle={styles.content}>
      {!session && !feedback ? <View style={styles.hero}><Text style={styles.heading}>5 araç · 3 seçenek</Text><Text style={styles.copy}>Doğru cevap 2.000 ₺ · Zor soru 4.000 ₺</Text></View> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}
      {awaitingQuestion && !feedback ? <Pressable accessibilityRole="button" accessibilityLabel="Sonraki soruyu yeniden yükle" onPress={refreshQuestion} style={styles.button}><Text style={styles.buttonText}>Soru bekleniyor · Yenile</Text></Pressable> : null}
      {!status ? <ActivityIndicator color={colors.brandBlue} /> : null}
      {status && !status.ready && !inProgress ? <Text style={styles.message}>Araçlar hazırlanıyor. Hakkın korunuyor.</Text> : null}
      {Platform.OS === 'web' ? <Text>Bu oyun Android ve iPhone uygulamasında oynanabilir.</Text> : <>
        {inProgress ? <Text style={styles.progress}>{session.run}. tur · {Math.min(5, session.answers.length + (inProgress ? 1 : 0))}/5 · {session.earnedCash.toLocaleString('tr-TR')} ₺</Text> : null}
        {inProgress && session?.question && active && !adBusy ? <CarQuizQuestion key={`${sessionId}:${session.question.index}`} question={session.question} onModelReady={() => setReadyQuestion(questionKey)} busy={busy || !!feedback || awaitingQuestion} onAnswer={choose} onRetry={refreshQuestion} /> : null}
        {!feedback && session?.status === 'completed' ? <View style={styles.card}><Text style={styles.heading}>Tur tamamlandı</Text><Text style={styles.result}>{session.answers.filter(item => item.correct).length}/5 doğru · {session.earnedCash.toLocaleString('tr-TR')} ₺</Text></View> : null}
        {!feedback && session?.status === 'expired' ? <Text style={styles.message}>Turun süresi doldu. Ödüllerin hesabında.</Text> : null}
        {!inProgress && !feedback && canStart && status?.ready ? <Pressable accessibilityRole="button" disabled={busy || adBusy} onPress={() => void begin()} style={styles.button}><Text style={styles.buttonText}>{busy ? 'Hazırlanıyor…' : status.runsStarted === 0 ? 'Ücretsiz başla' : 'Açılan tura başla'}</Text></Pressable> : null}
        {((!inProgress && !feedback && canWatch) || adBusy) ? <RewardedPromotionButton purpose="quiz" resumeNonce={status?.pendingAdNonce ?? undefined} disabled={busy} onBusyChange={setAdBusy} onMessage={text => setMessage(text)} /> : null}
        {status && !inProgress && status.runsStarted >= 3 ? <Text style={styles.message}>3/3 tur tamamlandı · Yenilenme 00.00</Text> : null}
      </>}
    </ScrollView>
    {feedback && active ? <View accessible accessibilityRole="alert" accessibilityLabel={feedback.correct ? 'Doğru cevap' : 'Yanlış cevap'} accessibilityLiveRegion="assertive" style={[styles.feedback, { backgroundColor: feedback.correct ? 'rgba(22, 129, 94, 0.45)' : 'rgba(204, 51, 68, 0.45)' }]}><Text style={styles.feedbackSymbol}>{feedback.correct ? '✓' : '✕'}</Text></View> : null}
  </ScreenSafeArea>;
}
const styles = StyleSheet.create({
  feedback: { position: 'absolute', inset: 0, zIndex: 100, elevation: 20, alignItems: 'center', justifyContent: 'center' },
  feedbackSymbol: { fontSize: 100, fontWeight: '900', color: colors.surface },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' },
  hero: { padding: 16, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary, backgroundColor: colors.surface, gap: 8 },
  heading: { fontSize: 20, fontWeight: '900', color: colors.ink },
  copy: { fontSize: 14, lineHeight: 22, color: colors.muted },
  progress: { fontSize: 14, lineHeight: 22, fontWeight: '700', color: colors.brandBlue },
  message: { fontSize: 14, lineHeight: 22, color: colors.ink },
  card: { padding: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary, borderRadius: radius.sm, gap: 12 },
  result: { fontSize: 17, lineHeight: 25, fontWeight: '800', color: colors.brandBlue },
  button: { minHeight: 52, backgroundColor: colors.brandBlue, borderRadius: radius.sm, padding: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.surface, fontWeight: '800', fontSize: 15 },
});
