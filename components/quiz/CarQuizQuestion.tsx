import { useEffect, useState, useCallback } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '../ui/LocalizedText';
import { QuizModel } from './QuizModel';
import { colors, radius } from '@/constants/theme';

type Props = { question: { index: number; kind?: 'vehicle' | 'model'; prompt?: string; rewardCash?: number; options: string[]; modelUrl: string | null }; busy: boolean; onAnswer: (option: number) => void; onRetry?: () => void; onModelReady?: () => void };
export function CarQuizQuestion({ question, busy, onAnswer, onRetry, onModelReady }: Props) {
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const onLoadState = useCallback((ready: boolean) => { setLoad(ready ? 'ready' : 'error'); if (ready) onModelReady?.(); }, [onModelReady]);
  useEffect(() => {
    setLoad('loading');
    const timer = setTimeout(() => setLoad(value => value === 'loading' ? 'error' : value), 30_000);
    return () => clearTimeout(timer);
  }, [attempt, question.modelUrl]);
  return <View style={styles.root}>
    <View style={styles.questionHeader}>
      <Text style={styles.questionPrompt}>{question.prompt ?? 'Bu araç hangisi?'}</Text>
      {question.kind === 'model' ? <Text accessibilityLabel="Zor soru, iki kat ödül" style={styles.bonus}>2× ödül</Text> : null}
    </View>
    <View style={styles.stage}>
      {question.modelUrl && load !== 'error' ? <QuizModel key={attempt} glbUrl={question.modelUrl} onLoadState={onLoadState} /> : null}
      {load === 'loading' && question.modelUrl ? <View pointerEvents="none" style={styles.overlay}><ActivityIndicator color={colors.brandBlue} /></View> : null}
      {load === 'error' || !question.modelUrl ? <View style={styles.overlay}><Text style={styles.center}>Araç yüklenemedi.</Text><Pressable accessibilityRole="button" onPress={() => { setAttempt(value => value + 1); onRetry?.(); }} style={styles.option}><Text>Yeniden dene</Text></Pressable></View> : null}
    </View>
    {question.options.map((label, option) => <Pressable key={`${question.index}:${option}`} accessibilityRole="button" accessibilityLabel={label} disabled={busy || load !== 'ready' || !question.modelUrl} onPress={() => onAnswer(option)} style={[styles.option, (busy || load !== 'ready') && styles.disabled]}><Text style={styles.optionText}>{String.fromCharCode(65 + option)} · {label}</Text></Pressable>)}
  </View>;
}
const styles = StyleSheet.create({ root: { gap: 12 }, questionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, questionPrompt: { flexGrow: 1, flexShrink: 1, fontSize: 16, fontWeight: '800', color: colors.ink }, bonus: { paddingHorizontal: 8, paddingVertical: 5, backgroundColor: colors.primary, color: colors.ink, fontSize: 12, fontWeight: '800' }, title: { fontSize: 20, fontWeight: '800', color: colors.ink }, stage: { width: '100%', aspectRatio: 1.35, maxHeight: 300, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: '#E9EBEE' }, overlay: { position: 'absolute', inset: 0, justifyContent: 'center', alignItems: 'center', padding: 16, gap: 12, backgroundColor: '#E9EBEE' }, center: { textAlign: 'center' }, hint: { color: colors.muted, fontSize: 12 }, option: { minHeight: 52, justifyContent: 'center', padding: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.sm }, optionText: { color: colors.ink, fontWeight: '700', fontSize: 15 }, disabled: { opacity: 0.5 } });
