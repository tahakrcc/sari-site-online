vi.mock('@/lib/modelPrefetch', () => ({ scheduleModelPrefetch: vi.fn(() => vi.fn()) }));
import { beforeEach, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';
const s = vi.hoisted(() => ({ slot: 0, overrides: {} as Record<number, unknown>, effects: [] as (() => void | (() => void))[],
  platform: 'android', focused: true, status: undefined as any, session: undefined as any, query: vi.fn(), mutate: vi.fn(), removed: vi.fn(), viewer: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: unknown) => {
    const slot = s.slot++;
    const value = Object.hasOwn(s.overrides, slot) ? s.overrides[slot] : typeof initial === 'function' ? initial() : initial;
    return [value, (next: any) => { s.overrides[slot] = typeof next === 'function' ? next(Object.hasOwn(s.overrides, slot) ? s.overrides[slot] : value) : next; }];
  },
  useEffect: (effect: () => void) => { s.effects.push(effect); }, useRef: (value: unknown) => ({ current: value }), useCallback: (fn: unknown) => fn,
}));
vi.mock('react-native', () => ({ Platform: { get OS() { return s.platform; } }, AppState: { currentState: 'active', addEventListener: () => ({ remove: s.removed }) }, View: 'View', ScrollView: 'Scroll', Pressable: 'Button', ActivityIndicator: 'Spinner', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('convex/react', () => ({ useQuery: s.query, useMutation: () => s.mutate }));
vi.mock('@/hooks/useIsFocused', () => ({ useIsFocused: () => s.focused }));
vi.mock('@/hooks/useScreenNow', () => ({ useScreenNow: () => Date.parse('2026-10-10T10:00:00Z') }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ back: vi.fn() }) }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'SafeScreen' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ads/RewardedPromotionButton', () => ({ RewardedPromotionButton: 'RewardedAd' }));
vi.mock('@/components/quiz/QuizModel', () => ({ QuizModel: 'Model' }));
import Screen from '../app/car-quiz';
import { CarQuizQuestion } from '../components/quiz/CarQuizQuestion';
function nodes(node: any): any[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}
beforeEach(() => {
  vi.useRealTimers(); s.slot = 0; s.overrides = {}; s.effects = []; s.focused = true;
  s.status = { ready: true, runsStarted: 0, unlockedRuns: 1, activeSessionId: null, latestSessionId: null };
  s.session = undefined; s.query.mockReset(); s.mutate.mockReset(); s.removed.mockReset();
  s.query.mockImplementation((ref, args) => args === 'skip' ? undefined : getFunctionName(ref) === 'carQuiz:status' ? s.status : s.session);
});
it('starts a free run and never mounts a model on the landing screen', async () => {
  s.mutate.mockResolvedValue({ sessionId: 'session' });
  const tree = nodes(Screen());
  expect(tree[0].type).toBe('SafeScreen');
  expect(tree.some(item => item.type === CarQuizQuestion)).toBe(false);
  const button = tree.find(item => item.type === 'Button' && nodes(item).some(child => child.props?.children === 'Ücretsiz başla'));
  expect(button).toBeDefined(); await button.props.onPress(); expect(s.mutate).toHaveBeenCalledWith({});
});
it.each([false, true])('unmounts 3D when inactive (background=%s), keeps an in-flight ad mounted', background => {
  s.status = { ...s.status, activeSessionId: 'session' };
  s.session = { status: 'active', run: 1, answers: [], earnedCash: 0, question: { index: 0, options: ['A', 'B', 'C', 'D'], modelUrl: 'https://example.com/model.glb' } };
  if (background) s.overrides[0] = false; else s.focused = false;
  s.overrides[1] = true; // native ad is still awaiting close or SSV
  const tree = nodes(Screen());
  expect(tree.some(item => item.type === CarQuizQuestion)).toBe(false);
  expect(tree.some(item => item.type === 'RewardedAd')).toBe(true);
  expect(s.query.mock.calls.every(call => call[1] === 'skip')).toBe(true);
});
it('offers an ad only after a completed run and hides it after the third run', () => {
  s.status = { ...s.status, runsStarted: 1, unlockedRuns: 1 };
  expect(nodes(Screen()).some(item => item.type === 'RewardedAd')).toBe(true);
  s.slot = 0; s.status = { ...s.status, runsStarted: 3, unlockedRuns: 3 };
  expect(nodes(Screen()).some(item => item.type === 'RewardedAd')).toBe(false);
});
it('blocks answering until 3D is loaded, and clears its timeout on unmount', () => {
  vi.useFakeTimers();
  const question = { index: 0, options: ['A', 'B', 'C', 'D'], modelUrl: 'https://example.com/model.glb' };
  const answer = vi.fn();
  let tree = nodes(CarQuizQuestion({ question, busy: false, onAnswer: answer }));
  expect(tree.filter(item => item.type === 'Button').every(item => item.props.disabled)).toBe(true);
  const dispose = s.effects[0](); expect(vi.getTimerCount()).toBe(1);
  if (dispose) dispose(); expect(vi.getTimerCount()).toBe(0);
  s.slot = 0; s.overrides[0] = 'ready';
  tree = nodes(CarQuizQuestion({ question, busy: false, onAnswer: answer }));
  const option = tree.find(item => item.type === 'Button'); expect(option.props.disabled).toBe(false);
  option.props.onPress(); expect(answer).toHaveBeenCalledWith(0); vi.useRealTimers();
});
it('does not offer a free start before daily content is prepared and removes its AppState listener', () => {
  s.status.ready = false;
  const tree = nodes(Screen());
  expect(tree.some(item => item.props?.children === 'Ücretsiz başla')).toBe(false);
  const disposers = s.effects.map(effect => effect()); disposers.forEach(dispose => { if (dispose) dispose(); }); expect(s.removed).toHaveBeenCalledOnce();
});
it.each([true, false])('prepares the next model behind color feedback (correct=%s) and auto-clears', correct => {
  vi.useFakeTimers();
  s.overrides[5] = { correct, questionIndex: 0 };
  s.status.activeSessionId = 'session';
  s.session = { status: 'active', run: 1, answers: [{ correct }], earnedCash: 0,
    question: { index: 1, options: ['A', 'B', 'C'], modelUrl: 'https://example.com/next.glb' } };
  const tree = nodes(Screen());
  const next = tree.find(item => item.type === CarQuizQuestion);
  expect(next.props.question.index).toBe(1); expect(next.props.busy).toBe(true);
  const overlay = tree.find(item => item.props?.accessibilityRole === 'alert');
  expect(overlay.props.accessibilityLabel).toBe(correct ? 'Doğru cevap' : 'Yanlış cevap');
  expect(tree.some(item => item.props?.children === 'Devam et')).toBe(false);
  const cleanups = s.effects.map(effect => effect());
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(800); expect(vi.getTimerCount()).toBe(0);
  cleanups.forEach(cleanup => { if (cleanup) cleanup(); });
  vi.useRealTimers();
});
it('does not unlock the answered question before the next server state arrives', () => {
  vi.useFakeTimers(); s.overrides[5] = { correct: true, questionIndex: 0 };
  s.status.activeSessionId = 'session';
  s.session = { status: 'active', run: 1, answers: [], earnedCash: 0,
    question: { index: 0, options: ['A', 'B', 'C'], modelUrl: 'https://example.com/current.glb' } };
  const tree = nodes(Screen());
  expect(tree.find(item => item.type === CarQuizQuestion).props.busy).toBe(true);
  const cleanups = s.effects.map(effect => effect());
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(800);
  expect(s.overrides[5]).toBeNull();
  s.overrides[7] = { sessionId: 'session', index: 0 };
  s.slot = 0;
  const waiting = nodes(Screen());
  expect(waiting.some(item => item.props?.accessibilityRole === 'alert')).toBe(false);
  expect(waiting.find(item => item.type === CarQuizQuestion).props.busy).toBe(true);
  expect(waiting.some(item => item.props?.accessibilityLabel === 'Sonraki soruyu yeniden yükle')).toBe(true);
  cleanups.forEach(cleanup => { if (cleanup) cleanup(); }); vi.useRealTimers();
});

it.each(['android', 'ios'])('renders quiz controls inside a safe scrolling screen on %s', platform => {
  s.platform = platform;
  const tree = nodes(Screen());
  expect(tree[0].type).toBe('SafeScreen');
  expect(tree.some(n => n.type === 'Scroll')).toBe(true);
  expect(tree.some(n => n.type === 'Button' && nodes(n).some(t => t.props?.children === 'Ücretsiz başla'))).toBe(true);
  expect(tree.some(n => n.props?.children === 'Bu oyun Android ve iPhone uygulamasında oynanabilir.')).toBe(false);
});

it.each(['android', 'ios'])('shows the model prompt and bonus without extra answer controls on %s', platform => {
  s.platform = platform; s.overrides[0] = 'ready';
  const tree = nodes(CarQuizQuestion({ question: { index: 3, kind: 'model', prompt: 'Bu Aurin hangi model?', rewardCash: 4000, options: ['A4', 'A6', 'A8'], modelUrl: 'https://example.com/car.glb' }, busy: false, onAnswer: vi.fn() }));
  expect(tree.some(node => node.props?.children === 'Bu Aurin hangi model?')).toBe(true);
  expect(tree.some(node => node.props?.children === '2× ödül')).toBe(true);
  expect(tree.filter(node => node.type === 'Button')).toHaveLength(3);
});

it.each(['android', 'ios'])('refreshes a missing model URL and scrolls a new question to the top on %s', platform => {
  s.platform = platform; s.status.activeSessionId = 'session';
  s.session = { status: 'active', run: 1, answers: [], earnedCash: 0, question: { index: 1, options: ['A', 'B', 'C'], modelUrl: null } };
  const tree = nodes(Screen());
  const scrollTo = vi.fn();
  tree.find(item => item.type === 'Scroll').props.ref.current = { scrollTo };
  const cleanups = s.effects.map(effect => effect());
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  const question = tree.find(item => item.type === CarQuizQuestion);
  s.slot = 0;
  const modelTree = nodes(CarQuizQuestion(question.props));
  modelTree.find(item => item.type === 'Button' && nodes(item).some(child => child.props?.children === 'Yeniden dene')).props.onPress();
  const refreshTime = s.overrides[6];
  expect(refreshTime).toBeGreaterThan(0);
  s.slot = 0; Screen();
  expect(s.query.mock.calls.at(-1)?.[1]).toEqual({ sessionId: 'session', now: refreshTime });
  cleanups.forEach(cleanup => { if (cleanup) cleanup(); });
});

it.each(['ios', 'android'])('prefetches only after the current model is ready on %s and cancels on cleanup', async platform => {
  s.platform = platform;
  const { scheduleModelPrefetch } = await import('./modelPrefetch');
  vi.mocked(scheduleModelPrefetch).mockClear();
  s.status.activeSessionId = 'session';
  s.session = { status: 'active', run: 1, answers: [], earnedCash: 0,
    nextModelUrl: 'https://next', question: { index: 0, options: ['A', 'B', 'C'], modelUrl: 'https://current' } };
  const question = nodes(Screen()).find(node => node.type === CarQuizQuestion);
  s.effects.forEach(effect => { const dispose = effect(); if (dispose) dispose(); });
  expect(scheduleModelPrefetch).not.toHaveBeenCalled();
  question.props.onModelReady(); s.slot = 0; s.effects = []; Screen();
  s.effects.forEach(effect => { const dispose = effect(); if (dispose) dispose(); });
  expect(scheduleModelPrefetch).toHaveBeenCalledExactlyOnceWith('https://next');
  const cancel = vi.mocked(scheduleModelPrefetch).mock.results.at(-1)!.value;
  expect(cancel).toHaveBeenCalledOnce();
  vi.mocked(scheduleModelPrefetch).mockClear(); s.focused = false; s.slot = 0; s.effects = []; Screen();
  s.effects.forEach(effect => { const dispose = effect(); if (dispose) dispose(); });
  expect(scheduleModelPrefetch).not.toHaveBeenCalled();
});
