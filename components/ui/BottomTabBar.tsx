import { isRouteActive, useSafeRouter } from '@/lib/navigation';
import { usePathname } from 'expo-router';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { colors } from '@/constants/theme';
import { GuideTarget } from '@/components/tutorial/GuideTargets';

const TABS: { label: string; icon: AppIconName; route: string }[] = [
  { label: 'Ana Sayfa', icon: 'menu', route: '/' },
  { label: 'İlanlar', icon: 'car', route: '/listings' },
  { label: 'İlan Ver', icon: 'add', route: '/create' },
  { label: 'Mesajlar', icon: 'message', route: '/messages' },
  { label: 'Profil', icon: 'settings', route: '/profile' },
];

// Stack ekranlarından ana sekmelere gitmek için kalıcı alt bar.
export function BottomTabBar() {
  const router = useSafeRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  if (keyboardVisible) return null;
  return (
    <GuideTarget id="nav.tabs" style={[styles.bar, { height: 64 + Math.max(insets.bottom, 8), paddingBottom: Math.max(insets.bottom, 8), paddingLeft: insets.left, paddingRight: insets.right }]}>
      {TABS.map((tab) => {
        const active = isRouteActive(pathname, tab.route as any);
        if (tab.route === '/create') {
          return (
            <GuideTarget key={tab.route} id="tab.create" style={styles.tab}><Pressable accessibilityRole="button" accessibilityLabel={tab.label} accessibilityState={{ selected: active, disabled: active }} disabled={active} onPress={() => router.push(tab.route as any)} style={styles.tabPressable}>
              <View style={styles.addButton}><AppIcon name="add" size={22} color={colors.surface} /></View>
              <Text style={styles.label}>{tab.label}</Text>
            </Pressable></GuideTarget>
          );
        }
        return (
          <GuideTarget key={tab.route} id={`tab.${tab.route === '/' ? 'home' : tab.route.slice(1)}`} style={styles.tab}><Pressable accessibilityRole="button" accessibilityLabel={tab.label} accessibilityState={{ selected: active, disabled: active }} disabled={active} onPress={() => router.push(tab.route as any)} style={styles.tabPressable}>
            <AppIcon name={tab.icon} size={20} color={active ? colors.brandBlue : colors.subtle} />
            <Text style={[styles.label, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable></GuideTarget>
        );
      })}
    </GuideTarget>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 72, paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabPressable: { width: '100%', flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 10, fontWeight: '700', color: colors.subtle },
  labelActive: { color: colors.brandBlue },
  addButton: { width: 44, height: 44, marginTop: -14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderWidth: 3, borderColor: colors.surface },
});
