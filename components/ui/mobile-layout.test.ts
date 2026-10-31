import React, { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ OS: 'ios' }));
vi.mock('react-native', () => ({
  Platform: native,
  View: 'View', Modal: 'NativeModal', FlatList: 'FlatList',
  ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable',
  StyleSheet: {
    create: (value: unknown) => value,
    flatten: (value: unknown) => Array.isArray(value) ? Object.assign({}, ...value) : value,
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView', SafeAreaProvider: 'SafeAreaProvider',
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-keyboard-controller', () => ({ KeyboardAvoidingView: 'KeyboardAvoidingView' }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'TextInput' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'AppIcon' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'MarketHeader' }));
vi.mock('@/components/ui/VehiclePhoto', () => ({ VehiclePhoto: 'VehiclePhoto' }));
vi.mock('@/components/ui/SystemStatusBar', () => ({ SystemStatusBar: 'SystemStatusBar' }));
vi.mock('@/data/mock', () => ({ formatPrice: String }));
vi.mock('@/lib/runtimeLocale', () => ({ runtimeLocaleTag: () => 'tr-TR' }));

import { ScreenSafeArea } from './ScreenSafeArea';
import { AppModal } from './AppModal';
import { GalleryVehiclePickerModal } from '../vehicle/GalleryVehiclePickerModal';

type Element = ReactElement<Record<string, any>>;
function elements(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap((child) => isValidElement(child)
    ? [child as Element, ...elements((child as Element).props.children)] : []);
}
// Native host components are replaced, but the actual application components run.
vi.stubGlobal('React', React);
afterEach(() => { native.OS = 'ios'; });

describe.each(['android', 'ios'])('%s mobile layout', (platform) => {
  it('keeps bottom actions inside a safe viewport without consuming the root top inset twice', () => {
    native.OS = platform;
    const action = React.createElement('Button', { style: { position: 'absolute', bottom: 0 } });
    const screen = ScreenSafeArea({ style: { flex: 1, backgroundColor: '#fff' }, children: action });
    expect(screen.type).toBe('SafeAreaView');
    expect(screen.props.edges).toEqual(['left', 'right', 'bottom']);
    expect(screen.props.children.type).toBe('View');
    expect(screen.props.children.props.children).toBe(action);
  });

  it('shrinks the searchable vehicle list with the keyboard and preserves selection and back callbacks', () => {
    native.OS = platform;
    const close = vi.fn();
    const select = vi.fn();
    const search = vi.fn();
    const vehicle = { id: 'car-1' } as any;
    const tree = GalleryVehiclePickerModal({
      visible: true, vehicles: [vehicle], search: '', loading: false, loadingMore: false,
      canLoadMore: false, emptyMessage: '', onSearch: search, onLoadMore: vi.fn(),
      onRetry: vi.fn(), onSelect: select, onDealDetails: vi.fn(), onWithdrawDeal: vi.fn(), onClose: close,
    });
    const nodes = elements(tree);
    const keyboard = nodes.find((node) => node.type === ('KeyboardAvoidingView' as any));
    expect(keyboard).toBeDefined();
    expect(keyboard!.props).toMatchObject({ behavior: 'padding', automaticOffset: true });
    const safe = elements(keyboard!.props.children).find((node) => node.type === ScreenSafeArea);
    expect(safe).toBeDefined();
    const list = elements(safe!.props.children).find((node) => node.type === ('FlatList' as any))!;
    expect(list.props.keyboardShouldPersistTaps).toBe('handled');
    list.props.renderItem({ item: vehicle }).props.onPress();
    expect(select).toHaveBeenCalledWith(vehicle);
    nodes.find((node) => node.type === ('TextInput' as any))!.props.onChangeText('test');
    expect(search).toHaveBeenCalledWith('test');
    tree.props.onRequestClose();
    expect(close).toHaveBeenCalledOnce();
  });

  it('lets long vehicle names wrap and keeps the price on a separate row', () => {
    native.OS = platform;
    const vehicle = { id: 'car-1', brand: 'Uzun marka', model: 'Uzun model adı', trim: 'Özel donanım paketi', year: 2025, mileage: 1000, marketValue: 12000000 } as any;
    const tree = GalleryVehiclePickerModal({
      visible: true, vehicles: [vehicle], search: '', loading: false, loadingMore: false,
      canLoadMore: false, emptyMessage: '', onSearch: vi.fn(), onLoadMore: vi.fn(),
      onRetry: vi.fn(), onSelect: vi.fn(), onDealDetails: vi.fn(), onWithdrawDeal: vi.fn(), onClose: vi.fn(),
    });
    const list = elements(tree).find((node) => node.type === ('FlatList' as any))!;
    const item = list.props.renderItem({ item: vehicle });
    const row = item.type.type(item.props);
    const nodes = elements(row);
    const title = nodes.find((node) => node.type === ('Text' as any) && Array.isArray(node.props.children) && node.props.children.includes(vehicle.model))!;
    expect(title).toBeDefined();
    expect(title.props.numberOfLines).toBeUndefined();
    const price = nodes.find((node) => node.type === ('View' as any) && node.props.style?.width === '100%');
    expect(price).toBeDefined();
    expect(nodes.some((node) => node.props.children === '12000000')).toBe(true);
  });

  it('gives each native modal its own inset provider and forwards the system back action', () => {
    native.OS = platform;
    const close = vi.fn();
    const modal = AppModal({ visible: true, transparent: true, onRequestClose: close, children: 'body' });
    expect(modal.props.children.type).toBe('SafeAreaProvider');
    expect(modal.props).toMatchObject({ statusBarTranslucent: true, navigationBarTranslucent: true });
    modal.props.onRequestClose();
    expect(close).toHaveBeenCalledOnce();
  });
});

describe.each(['android', 'ios'])('%s searchable screen', (platform) => {
  it('can keep the existing virtualized list inside a keyboard-resizing viewport', () => {
    native.OS = platform;
    const list = React.createElement('FlatList', { data: ['last item'] });
    const tree = ScreenSafeArea({ style: { flex: 1 }, keyboardAvoiding: true, children: list } as any);
    const keyboard = elements(tree).find((node) => node.type === ('KeyboardAvoidingView' as any));
    expect(keyboard).toBeDefined();
    expect(keyboard!.props).toMatchObject({ behavior: 'padding', automaticOffset: true });
    expect(elements(keyboard!.props.children).some((node) => node.type === ('FlatList' as any) && node.props.data === list.props.data)).toBe(true);
    expect(elements(tree).some((node) => node.type === ('ScrollView' as any))).toBe(false);
  });
});

import { ModalDrawerFrame } from './ModalDrawerFrame';
import { KeyboardModalFrame } from './KeyboardModalFrame';
import { Vehicle3DShell } from '../3d/Vehicle3DShell';

describe.each(['android', 'ios'])('%s remaining modal frames', (platform) => {
  it.each([true, false])('drawer keyboard=%s protects all four edges inside the modal', (keyboard) => {
    native.OS = platform;
    const close = vi.fn();
    const tree = ModalDrawerFrame({ keyboard, style: { width: '88%', height: '100%' }, children: React.createElement('Button', { onPress: close }) });
    expect(tree.type).toBe(keyboard ? 'KeyboardAvoidingView' : 'View');
    if (keyboard) expect(tree.props).toMatchObject({ behavior: 'padding', automaticOffset: true });
    const safe = elements(tree).find((node) => node.type === ('SafeAreaView' as any))!;
    expect(safe.props.edges).toEqual(['top', 'bottom', 'left', 'right']);
    elements(safe.props.children)[0].props.onPress();
    expect(close).toHaveBeenCalledOnce();
  });

  it('searchable modal keeps its list in a bounded safe viewport', () => {
    native.OS = platform;
    const tree = KeyboardModalFrame({ style: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }, children: React.createElement('FlatList') });
    const keyboard = elements(tree).find((node) => node.type === ('KeyboardAvoidingView' as any))!;
    expect(keyboard.props).toMatchObject({ automaticOffset: true, behavior: 'padding' });
    const safe = elements(keyboard.props.children).find((node) => node.type === ('SafeAreaView' as any))!;
    // Omitted edges mean all edges in react-native-safe-area-context.
    expect(safe.props.edges).toBeUndefined();
    expect(elements(safe.props.children).some((node) => node.type === ('FlatList' as any))).toBe(true);
  });

  it('3D window protects side cutouts and forwards both close actions', () => {
    native.OS = platform;
    const close = vi.fn();
    const tree = Vehicle3DShell({ visible: true, ready: true, unavailable: false, onClose: close, children: 'scene' });
    const safe = elements(tree).find((node) => node.type === ('SafeAreaView' as any))!;
    expect(safe.props.edges).toEqual(['top', 'bottom', 'left', 'right']);
    tree.props.onRequestClose();
    elements(tree).find((node) => node.props.accessibilityLabel === '3D görünümü kapat')!.props.onPress();
    expect(close).toHaveBeenCalledTimes(2);
  });
});
