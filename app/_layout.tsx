import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors } from '@/constants/theme';
import { ConvexClientProvider } from '@/providers/ConvexClientProvider';
import { AuthGate } from '@/components/auth/AuthGate';
import { SystemStatusBar } from '@/components/ui/SystemStatusBar';

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
  },
};

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ConvexClientProvider>
        <ThemeProvider value={navigationTheme}>
          <StatusBar hidden />
          <SystemStatusBar />
          <AuthGate>
            <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="listing/[id]" />
          <Stack.Screen name="market/[section]" />
          <Stack.Screen name="classified/[id]" />
          <Stack.Screen name="classified/new" />
          <Stack.Screen name="search" />
          <Stack.Screen name="player/[id]" />
          <Stack.Screen name="inspection/[id]" />
          <Stack.Screen name="purchase/[id]" />
          <Stack.Screen name="offer/[id]" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="price-alert/[id]" />
          <Stack.Screen name="watchlist" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="profile/level" />
          <Stack.Screen name="reviews" />
          <Stack.Screen name="review/[id]" />
          <Stack.Screen name="collections" />
          <Stack.Screen name="auctions" />
          <Stack.Screen name="auction/[id]" />
          <Stack.Screen name="gallery/manage" />
          <Stack.Screen name="gallery/[id]" />
          <Stack.Screen name="gallery/sell" />
          <Stack.Screen name="gallery/deals" />
          <Stack.Screen name="buy-requests" />
          <Stack.Screen name="buy-request/new" />
          <Stack.Screen name="garage-contest" />
          <Stack.Screen name="share-studio" />
          <Stack.Screen name="promote-listing" />
              <Stack.Screen name="admin/seed" />
              <Stack.Screen name="admin/generate" />
              <Stack.Screen name="admin/moderation" />
              <Stack.Screen name="admin/auction/new" />
              <Stack.Screen name="my-listings" />
              <Stack.Screen name="inventory" />
              <Stack.Screen name="galleries" />
              <Stack.Screen name="bookings" />
            </Stack>
          </AuthGate>
        </ThemeProvider>
      </ConvexClientProvider>
    </SafeAreaProvider>
  );
}
