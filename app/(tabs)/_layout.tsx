import { Tabs } from 'expo-router';
import { SymbolView, SymbolViewProps } from 'expo-symbols';
import lightWeight from 'expo-symbols/androidWeights/light';
import { ColorValue, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { useLocale } from '@/providers/LocaleProvider';

const icons: Record<string, SymbolViewProps['name']> = {
  home: { ios: 'house', android: 'home', web: 'home' },
  listings: { ios: 'car.side', android: 'directions_car', web: 'directions_car' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  messages: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
  profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
};

export default function TabLayout() {
  const { t } = useLocale();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandBlue,
        tabBarInactiveTintColor: colors.subtle,
        tabBarLabelStyle: styles.label,
        tabBarStyle: styles.bar,
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <TabIcon name={icons.home} color={color} /> }} />
      <Tabs.Screen name="listings" options={{ title: t('tabs.listings'), tabBarIcon: ({ color }) => <TabIcon name={icons.listings} color={color} /> }} />
      <Tabs.Screen
        name="create"
        options={{
          title: t('tabs.create'),
          tabBarIcon: () => (
            <View style={styles.addButton}><SymbolView name={icons.add} size={24} tintColor={colors.surface} weight={{ ios: 'light', android: lightWeight }} /></View>
          ),
        }}
      />
      <Tabs.Screen name="messages" options={{ title: t('tabs.messages'), tabBarIcon: ({ color }) => <TabIcon name={icons.messages} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: ({ color }) => <TabIcon name={icons.profile} color={color} /> }} />
    </Tabs>
  );
}

function TabIcon({ name, color }: { name: SymbolViewProps['name']; color: ColorValue }) {
  return <SymbolView name={name} size={22} tintColor={color} weight={{ ios: 'light', android: lightWeight }} />;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 72, paddingTop: 8, paddingBottom: 8 },
  label: { fontSize: 10, fontWeight: '700' },
  addButton: { width: 44, height: 44, marginTop: -14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderWidth: 3, borderColor: colors.surface },
});
