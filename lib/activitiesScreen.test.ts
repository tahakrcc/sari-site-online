import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';
const s = vi.hoisted(() => ({ level: 100, active: true, query: vi.fn(), push: vi.fn(), back: vi.fn(), quiz: undefined as any }));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Button', ScrollView: 'Scroll', Platform: { OS: 'android' }, StyleSheet: { create: (x: unknown) => x } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
vi.mock('convex/react', () => ({ useQuery: s.query }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'SafeScreen' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => s.active }));
vi.mock('@/hooks/useScreenNow', () => ({ useScreenNow: () => 60000 }));
vi.mock('@/store/player', () => ({ usePlayerStore: (fn: any) => fn({ player: { level: s.level } }) }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ push: s.push, back: s.back }) }));
import Screen from '../app/activities';
import { HomeShortcuts } from '../components/ui/HomeShortcuts';
vi.stubGlobal('React', React);
function nodes(node: any): any[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (typeof node.type === 'function') return nodes(node.type(node.props));
  return [node, ...nodes(node.props?.children)];
}
beforeEach(() => {
  s.level = 100; s.active = true; s.push.mockReset(); s.back.mockReset(); s.query.mockReset();
  s.quiz = { ready: true, activeSessionId: null, runsStarted: 0, unlockedRuns: 1 };
  s.query.mockImplementation((ref, args) => args === 'skip' ? undefined : getFunctionName(ref) === 'carQuiz:status' ? s.quiz : { paidVotesRemaining: 4, hasMatch: true });
});
it('opens activities from a single calendar button and hides it when disabled', () => {
  const buttons = nodes(HomeShortcuts({ enabled: true })).filter(n => n.type === 'Button');
  expect(buttons).toHaveLength(1); buttons[0].props.onPress();
  expect(s.push).toHaveBeenCalledWith('/activities');
  expect(HomeShortcuts({ enabled: false })).toBeNull();
  expect(s.query).not.toHaveBeenCalled();
});
it('shows the number of unfinished activities on the home button', () => {
  const tree = nodes(HomeShortcuts({ enabled: true, count: 2 }));
  expect(tree.find(n => n.type === 'Button').props.accessibilityLabel).toContain('2 bekleyen etkinlik');
  expect(tree.some(n => n.type === 'Text' && n.props.children === 2)).toBe(true);
});
it('marks an unfinished vehicle quiz on the activities page', () => {
  const tree = nodes(Screen());
  expect(tree.find(n => n.type === 'Button').props.accessibilityLabel).toContain('Bekleyen etkinlik');
  s.quiz = { ...s.quiz, runsStarted: 1 };
  const completed = nodes(Screen());
  expect(completed.find(n => n.type === 'Button').props.accessibilityLabel).not.toContain('Bekleyen etkinlik');
});
it('opens all five destinations and supports header back navigation', () => {
  const tree = nodes(Screen());
  tree.filter(n => n.type === 'Button').forEach(n => n.props.onPress());
  expect(s.push.mock.calls.map(c => c[0])).toEqual(['/car-quiz', '/daily-duel', '/market', '/emergency-listings', '/album']);
  tree.find(n => n.type === 'Header').props.onBack(); expect(s.back).toHaveBeenCalledOnce();
});
it('preserves level locks and does not query locked duel status', () => {
  s.level = 1;
  const buttons = nodes(Screen()).filter(n => n.type === 'Button');
  expect(buttons.map(n => n.props.disabled)).toEqual([false, true, true, false, false]);
  expect(s.query.mock.calls[1][1]).toBe('skip');
});
it('releases both status subscriptions when inactive', () => {
  s.active = false; Screen();
  expect(s.query.mock.calls.every(c => c[1] === 'skip')).toBe(true);
});
it('uses a safe scrollable screen and shows a resumable quiz', () => {
  s.quiz.activeSessionId = 'session';
  const tree = nodes(Screen());
  expect(tree[0].type).toBe('SafeScreen');
  expect(tree.some(n => n.type === 'Scroll')).toBe(true);
  expect(tree.find(n => n.type === 'Button').props.accessibilityLabel).toContain('Devam et');
});
