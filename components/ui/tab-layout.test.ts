import React from 'react';
import { describe, expect, it, vi } from 'vitest';
const device = vi.hoisted(() => ({ OS: 'ios', bottom: 34, scale: 1 }));
vi.mock('react-native', () => ({ Platform: device, View: 'View', StyleSheet: { create: (v: unknown) => v } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: device.bottom, left: 0, right: 0 }) }));
vi.mock('expo-router', () => ({ Tabs: Object.assign(() => null, { Screen: 'TabScreen' }) }));
vi.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('@expo/vector-icons/MaterialIcons', () => ({ default: 'MaterialIcons' }));
vi.mock('@/store/player', () => ({ usePlayerStore: (select: (state: unknown) => unknown) => select({ player: {} }) }));
vi.mock('@/providers/LocaleProvider', () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/api', () => ({ useMessageCenterSummary: () => ({ total: 0 }) }));
vi.mock('@/hooks/useAppFontScale', () => ({ useAppFontScale: () => device.scale }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
import TabLayout from '../../app/(tabs)/_layout';
vi.stubGlobal('React', React);

describe('native tab bar safe area', () => {
  it.each([['ios', 34], ['ios', 0], ['android', 48], ['android', 0]] as const)(
    '%s bottom inset %i stays outside the tab controls', (platform, bottom) => {
      device.OS = platform; device.bottom = bottom;
      const options = TabLayout().props.screenOptions;
      const style = Object.assign({}, ...options.tabBarStyle.filter(Boolean));
      expect(style.paddingBottom).toBeGreaterThanOrEqual(bottom);
      expect(style.height - style.paddingBottom).toBeGreaterThanOrEqual(56);
      expect(options.tabBarHideOnKeyboard).toBe(true);
    },
  );
});

it.each(['android', 'ios'])('expands tab controls for large text on %s without truncating labels', platform => {
  device.OS = platform; device.bottom = 34; device.scale = 1;
  const normal = Object.assign({}, ...TabLayout().props.screenOptions.tabBarStyle.filter(Boolean));
  device.scale = 1.3;
  const options = TabLayout().props.screenOptions;
  const large = Object.assign({}, ...options.tabBarStyle.filter(Boolean));
  expect(large.height).toBeGreaterThan(normal.height);
  const label = options.tabBarLabel({children: 'Ana Sayfa', color: '#123456'});
  expect(label.props.numberOfLines).toBeUndefined();
  expect(label.props.children).toBe('Ana Sayfa');
  device.scale = 1;
});
