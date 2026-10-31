import { usePlayerStore } from '@/store/player';
import { Tabs } from 'expo-router';
import { SymbolView, SymbolViewProps } from 'expo-symbols';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ColorValue, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';

import { useAppFontScale } from '@/hooks/useAppFontScale';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';
import { useLocale } from '@/providers/LocaleProvider';
import { useMessageCenterSummary } from '@/hooks/api';

const icons: Record<string, { ios: string; android: string; web: string }> = {
  home: { ios: 'house', android: 'home', web: 'home' },
  listings: { ios: 'car.side', android: 'directions_car', web: 'directions_car' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  messages: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
  gallery: { ios: 'building.2', android: 'storefront', web: 'storefront' },
  profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
};

export default function TabLayout() {
  const { t } = useLocale();
  const hasGallery = usePlayerStore(state => Boolean(state.player.gallery));
  const insets = useSafeAreaInsets();
  const fontScale = useAppFontScale();
  const reducedMotion = useReducedMotion();
  const messageCenterBadge = useMessageCenterSummary()?.total ?? 0;
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        animation: reducedMotion ? 'none' : 'shift',
        transitionSpec: { animation: 'timing', config: { duration: 460 } },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.brandBlue,
        tabBarInactiveTintColor: colors.subtle,
        tabBarLabelStyle: styles.label,
        tabBarLabel: ({ children, color }) => <Text style={[styles.label, { color }]}>{children}</Text>,
        tabBarAllowFontScaling: false,
        tabBarStyle: [
          styles.bar,
          (Platform.OS === 'android' || Platform.OS === 'ios') && {
            height: 64 + Math.ceil((fontScale - 1) * 48) + insets.bottom,
            paddingBottom: Math.max(insets.bottom, 6),
          },
        ],
      }}>
      <Tabs.Screen name="index" listeners={({ navigation }) => ({ tabPress: (event) => { if (navigation.isFocused()) event.preventDefault(); } })} options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <TabIcon name={icons.home} color={color} /> }} />
      <Tabs.Screen name="listings" listeners={({ navigation }) => ({ tabPress: (event) => { if (navigation.isFocused()) event.preventDefault(); } })} options={{ title: t('tabs.listings'), tabBarIcon: ({ color }) => <TabIcon name={icons.listings} color={color} /> }} />
      <Tabs.Screen
        name="create"
        listeners={({ navigation }) => ({ tabPress: (event) => { if (navigation.isFocused()) event.preventDefault(); } })}
        options={{
          title: t('tabs.create'),
          tabBarIcon: () => (
            <View style={styles.addButton}><TabIcon name={icons.add} color={colors.surface} size={24} /></View>
          ),
        }}
      />
      <Tabs.Screen name="messages" listeners={({ navigation }) => ({ tabPress: (event) => { if (navigation.isFocused()) event.preventDefault(); } })} options={{ title: t('tabs.messages'), tabBarIcon: ({ color }) => <TabIcon name={icons.messages} color={color} />, tabBarBadge: messageCenterBadge > 0 ? messageCenterBadge : undefined, tabBarBadgeStyle: styles.badge }} />
      <Tabs.Screen name="profile" listeners={({ navigation }) => ({ tabPress: (event) => { if (navigation.isFocused()) event.preventDefault(); } })} options={{ title: hasGallery ? 'Galerim' : t('tabs.profile'), tabBarIcon: ({ color }) => <TabIcon name={hasGallery ? icons.gallery : icons.profile} color={color} /> }} />
    </Tabs>
  );
}

function TabIcon({ name, color, size = 22 }: { name: { ios: string; android: string; web: string }; color: ColorValue; size?: number }) {
  if (Platform.OS === 'android') {
    return (
      <MaterialIcons
        name={name.android.replaceAll('_', '-') as React.ComponentProps<typeof MaterialIcons>['name']}
        size={size}
        color={color}
      />
    );
  }
  return <SymbolView name={name.ios as SymbolViewProps['name']} size={size} tintColor={color} weight="light" />;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 72, paddingTop: 8, paddingBottom: 8 },
  label: { fontSize: 10, lineHeight: 13, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  badge: { backgroundColor: '#E53935', color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  addButton: { width: 44, height: 44, marginTop: -14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderWidth: 3, borderColor: colors.surface },
});
