import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { colors } from '@/constants/theme';

const TABS: { label: string; icon: AppIconName; route: string }[] = [
  { label: 'Ana Sayfa', icon: 'menu', route: '/' },
  { label: 'İlanlar', icon: 'car', route: '/listings' },
  { label: 'İlan Ver', icon: 'add', route: '/create' },
  { label: 'Mesajlar', icon: 'message', route: '/messages' },
  { label: 'Profil', icon: 'settings', route: '/profile' },
];

// Stack ekranlarında (emlak/eşya) ana sekmelere gitmek için kalıcı alt bar.
export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <View style={styles.bar}>
      {TABS.map((tab) => {
        const active = pathname === tab.route;
        if (tab.route === '/create') {
          return (
            <Pressable key={tab.route} accessibilityLabel={tab.label} onPress={() => router.push(tab.route as any)} style={styles.tab}>
              <View style={styles.addButton}><AppIcon name="add" size={22} color={colors.surface} /></View>
              <Text style={styles.label}>{tab.label}</Text>
            </Pressable>
          );
        }
        return (
          <Pressable key={tab.route} accessibilityLabel={tab.label} onPress={() => router.push(tab.route as any)} style={styles.tab}>
            <AppIcon name={tab.icon} size={20} color={active ? colors.brandBlue : colors.subtle} />
            <Text style={[styles.label, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 72, paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 10, fontWeight: '700', color: colors.subtle },
  labelActive: { color: colors.brandBlue },
  addButton: { width: 44, height: 44, marginTop: -14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderWidth: 3, borderColor: colors.surface },
});
