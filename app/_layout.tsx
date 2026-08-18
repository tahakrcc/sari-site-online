import { useEffect } from 'react';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSettings } from '@/store/settings';

import { colors } from '@/constants/theme';
import { ConvexClientProvider } from '@/providers/ConvexClientProvider';
import { AuthGate } from '@/components/auth/AuthGate';
import { SystemStatusBar } from '@/components/ui/SystemStatusBar';
import { LocaleProvider } from '@/providers/LocaleProvider';
import { AppAlertHost } from '@/components/ui/AppAlertHost';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import { InspectionWatcher } from '@/components/InspectionWatcher';
import { GuideTargetProvider } from '@/components/tutorial/GuideTargets';
import { GuideOverlay } from '@/components/tutorial/GuideOverlay';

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
  // Cihaz grafik/3D kalitesi tercihini bir kez yükle (#3).
  useEffect(() => { useSettings.getState().loadSettings(); }, []);

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
      <LocaleProvider>
        <ConvexClientProvider>
        <ThemeProvider value={navigationTheme}>
          <StatusBar hidden />
          <SystemStatusBar />
          <AppAlertHost />
          <GuideTargetProvider><AuthGate>
            <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="listing/[id]" />
          <Stack.Screen name="search" />
          <Stack.Screen name="player/[id]" />
          <Stack.Screen name="inspection/[id]" />
          <Stack.Screen name="purchase/[id]" />
          <Stack.Screen name="offer/[id]" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="price-alert/[id]" />
          <Stack.Screen name="watchlist" />
          <Stack.Screen name="rewards" />
          <Stack.Screen name="missions" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="profile/level" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/appearance" />
          <Stack.Screen name="profile/showcase" />
          <Stack.Screen name="vehicle/[id]" />
          <Stack.Screen name="players" />
          <Stack.Screen name="player-connections/[id]" />
          <Stack.Screen name="blocked" />
          <Stack.Screen name="my-reports" />
          <Stack.Screen name="reviews" />
          <Stack.Screen name="review/[id]" />
          <Stack.Screen name="collections" />
          <Stack.Screen name="auctions" />
          <Stack.Screen name="auction/[id]" />
          <Stack.Screen name="gallery/manage" />
          <Stack.Screen name="gallery/dashboard" />
          <Stack.Screen name="gallery/[id]" />
          <Stack.Screen name="gallery/sell" />
          <Stack.Screen name="gallery/deals" />
          <Stack.Screen name="buy-requests" />
          <Stack.Screen name="buy-request/new" />
          <Stack.Screen name="garage-contest" />
          <Stack.Screen name="promote-listing" />
          <Stack.Screen name="legal" />
              <Stack.Screen name="admin/seed" />
              <Stack.Screen name="admin/generate" />
              <Stack.Screen name="admin/model-photos" />
              <Stack.Screen name="admin/moderation" />
              <Stack.Screen name="admin/auction/new" />
              <Stack.Screen name="my-listings" />
              <Stack.Screen name="inventory" />
              <Stack.Screen name="galleries" />
              <Stack.Screen name="admin/vehicles/new" />
              <Stack.Screen name="admin/index" />
              <Stack.Screen name="admin/players" />
              <Stack.Screen name="admin/player/[id]" />
              <Stack.Screen name="admin/broadcast" />
              <Stack.Screen name="admin/announcements" />
              <Stack.Screen name="admin/audit" />
            </Stack>
            <InspectionWatcher />
            <GuideOverlay />
          </AuthGate></GuideTargetProvider>
        </ThemeProvider>
        </ConvexClientProvider>
      </LocaleProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}
