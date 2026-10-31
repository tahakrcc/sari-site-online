import { getFunctionName } from 'convex/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ slot: 0, values: [] as any[], effects: [] as (() => any)[], status: { state: 'pending' } as any, message: vi.fn(), mutations: vi.fn(), cancel: vi.fn(), handlers: {} as Record<string, (...args: any[]) => any> }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: unknown) => { const slot = s.slot++; return [slot in s.values ? s.values[slot] : initial, (value: unknown) => { s.values[slot] = value; }]; },
  useRef: (value: unknown) => ({ current: value }), useEffect: (effect: () => void) => { s.effects.push(effect); },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, Pressable: 'Button', View: 'View', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('convex/react', () => ({ useMutation: (ref: any) => (args: any) => { if (getFunctionName(ref).includes('cancel')) s.cancel(args); return s.mutations(args); } }));
vi.mock('@/hooks/useRewardIntentStatus', () => ({ useRewardIntentStatus: () => s.status }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('react-native-google-mobile-ads', () => ({ default: () => ({ initialize: async () => {} }), AdEventType: { CLOSED: 'closed', ERROR: 'error' }, AdsConsent: { gatherConsent: async () => ({ canRequestAds: true }) }, RewardedAd: { createForAdRequest: () => ({ addAdEventListener: (event: string, handler: (...args: any[]) => any) => { s.handlers[event] = handler; return vi.fn(); }, load: vi.fn(), show: async () => {} }) }, RewardedAdEventType: { LOADED: 'loaded', EARNED_REWARD: 'earned' }, TestIds: { REWARDED: 'sample' } }));
import { RewardedPromotionButton } from './RewardedPromotionButton.native';
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('__DEV__', false); s.slot = 0; s.values = ['nonce', true, 'Ödül doğrulanıyor…', true]; s.effects = []; s.status = { state: 'pending' }; s.message.mockReset(); s.cancel.mockReset(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it.each(['quiz', 'promotion'] as const)('releases %s busy state after 8 seconds without dropping its pending receipt', purpose => {
  RewardedPromotionButton({ purpose, listingGameId: 'car', onMessage: s.message });
  const cleanup = s.effects.at(-1)!();
  vi.advanceTimersByTime(7_999); expect(s.values[1]).toBe(true);
  vi.advanceTimersByTime(1); expect(s.values[1]).toBe(false); expect(s.values[0]).toBe('nonce');
  expect(s.message).toHaveBeenCalledOnce();
  s.slot = 0; s.effects = [];
  const button = RewardedPromotionButton({ purpose, listingGameId: 'car', onMessage: s.message });
  expect(button.props.disabled).toBe(true);
  expect(button.props.children.props.children).toContain('Onay bekleniyor');
  cleanup(); expect(vi.getTimerCount()).toBe(0);
});
it('does not finish early when SSV arrives before the full-screen ad closes', () => {
  s.values[3] = false; s.status = { state: 'completed' };
  RewardedPromotionButton({ listingGameId: 'car', onMessage: s.message });
  s.effects.at(-2)!(); expect(s.message).not.toHaveBeenCalled(); expect(s.values[1]).toBe(true);
});
it('accepts late server completion after releasing busy state', () => {
  s.values[1] = false; s.status = { state: 'completed' };
  RewardedPromotionButton({ purpose: 'quiz', onMessage: s.message });
  s.effects.at(-2)!();
  expect(s.values[0]).toBeUndefined(); expect(s.message).toHaveBeenCalledWith('Yeni beş soruluk turun açıldı.', true);
});
it('cleans the pending delay on unmount and handles resumed pending receipts', () => {
  RewardedPromotionButton({ resumeNonce: 'nonce', purpose: 'quiz', onMessage: s.message });
  const cleanup = s.effects.at(-1)!(); cleanup(); vi.advanceTimersByTime(30_000);
  expect(s.message).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
});

it.each([true, false])('local test rewards require the earned callback before close (earned=%s)', async earned => {
  vi.stubGlobal('__DEV__', true); vi.stubEnv('EXPO_PUBLIC_CONVEX_URL', 'http://127.0.0.1:3210');
  s.values = []; s.handlers = {}; s.mutations.mockReset(); s.mutations.mockResolvedValue({ nonce: 'quiz:local', accountToken: 'token', resumed: false });
  const button = RewardedPromotionButton({ purpose: 'quiz', onMessage: s.message });
  await button.props.onPress();
  expect(s.mutations).toHaveBeenCalledExactlyOnceWith({});
  s.handlers.loaded();
  if (earned) s.handlers.earned();
  s.handlers.closed();
  expect(s.mutations).toHaveBeenLastCalledWith({ nonce: 'quiz:local' });
  // A skipped ad cancels the reservation and reports failure; an earned ad waits for its receipt.
  expect(s.message.mock.calls.some(call => String(call[0]).includes('tamamlanmadı'))).toBe(!earned);
});

it.each(['quiz', 'promotion'] as const)('cancels an unshown %s reservation when leaving during loading', async purpose => {
  vi.stubEnv('EXPO_PUBLIC_ADMOB_REWARDED_IOS', 'production-test-unit');
  s.values = []; s.handlers = {}; s.mutations.mockReset().mockResolvedValue({ nonce: 'fresh', accountToken: 'token', resumed: false });
  const button = RewardedPromotionButton({ purpose, listingGameId: 'car', onMessage: s.message });
  const unmount = s.effects[0]();
  await button.props.onPress();
  expect(vi.getTimerCount()).toBe(1);
  unmount();
  expect(s.cancel).toHaveBeenCalledExactlyOnceWith({ nonce: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});
it.each([false, true])('preserves a shown ad on exit, including earned=%s', async earned => {
  vi.stubEnv('EXPO_PUBLIC_ADMOB_REWARDED_IOS', 'production-test-unit');
  s.values = []; s.handlers = {}; s.mutations.mockReset().mockResolvedValue({ nonce: 'shown', accountToken: 'token', resumed: false });
  const button = RewardedPromotionButton({ purpose: 'quiz', onMessage: s.message });
  const unmount = s.effects[0]();
  await button.props.onPress(); s.handlers.loaded();
  if (earned) s.handlers.earned();
  unmount();
  expect(s.cancel).not.toHaveBeenCalled();
});
it.each([false, true])('handles leaving before intent creation resolves without canceling resumed=%s receipts', async resumed => {
  s.values = []; s.mutations.mockReset();
  let resolve!: (value: unknown) => void;
  s.mutations.mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValue(undefined);
  const button = RewardedPromotionButton({ purpose: 'quiz', onMessage: s.message });
  const unmount = s.effects[0]();
  const starting = button.props.onPress();
  await vi.waitFor(() => expect(resolve).toBeDefined());
  unmount(); resolve({ nonce: 'late', accountToken: 'token', resumed }); await starting;
  if (resumed) expect(s.cancel).not.toHaveBeenCalled();
  else expect(s.cancel).toHaveBeenCalledExactlyOnceWith({ nonce: 'late' });
});
