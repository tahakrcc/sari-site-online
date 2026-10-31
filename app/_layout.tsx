import '@/lib/threeNativePolyfill';
import { useEffect } from 'react';
import { LogBox, Platform } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { useReducedMotion } from 'react-native-reanimated';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { useSettings } from '@/store/settings';

import { colors } from '@/constants/theme';
import { ConvexClientProvider } from '@/providers/ConvexClientProvider';
import { AuthGate } from '@/components/auth/AuthGate';
import { SystemStatusBar } from '@/components/ui/SystemStatusBar';
import { LocaleProvider } from '@/providers/LocaleProvider';
import { AppAlertHost } from '@/components/ui/AppAlertHost';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import { InspectionWatcher } from '@/components/InspectionWatcher';
import { PushRegistrar } from '@/components/PushRegistrar';
import { AppResumeGate } from '@/components/AppResumeGate';
import { ForegroundNotificationBanner } from '@/components/ForegroundNotificationBanner';

import { OfflineNotice } from '@/components/OfflineNotice';
import { GuideTargetProvider } from '@/components/tutorial/GuideTargets';
import { GuideOverlay } from '@/components/tutorial/GuideOverlay';
import { NetworkStatusProvider } from '@/providers/NetworkStatusProvider';
import { MinimumVersionGate } from '@/components/MinimumVersionGate';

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

// Native'de glb texture yüklemesi (Expo Go) 'Image' hatası verir; 3D zaten
// güvenli fallback'e düşer. Dev LogBox'ı bu gürültüyle kirletme.
LogBox.ignoreLogs(["Property 'Image' doesn't exist", /Could not load .*\.glb/]);

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  // Cihaz grafik/3D kalitesi tercihini bir kez yükle (#3).
  useEffect(() => { useSettings.getState().loadSettings(); }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <KeyboardProvider>
      <AppErrorBoundary>
      <LocaleProvider>
        <ConvexClientProvider>
        <NetworkStatusProvider>
        <ThemeProvider value={navigationTheme}>
          <MinimumVersionGate>
          <StatusBar hidden={Platform.OS !== 'android'} style="light" />
          <SystemStatusBar />
          <AppAlertHost />
          <GuideTargetProvider><AuthGate>
            <Stack screenOptions={{
              headerShown: false,
              animation: reducedMotion ? 'none' : Platform.OS === 'ios' ? 'simple_push' : Platform.OS === 'android' ? 'ios_from_right' : 'default',
              animationDuration: 560,
            }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="listing/[id]" />
          <Stack.Screen name="listing/edit/[id]" />
          <Stack.Screen name="listing/edit-request/[id]" />
          <Stack.Screen name="search" />
          <Stack.Screen name="player/[id]" />
          <Stack.Screen name="inspection/[id]" />
          <Stack.Screen name="purchase/[id]" />
          <Stack.Screen name="offer/[id]" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="price-alert/[id]" />
          <Stack.Screen name="watchlist" />
          <Stack.Screen name="rewards" />
          <Stack.Screen name="store" />
          <Stack.Screen name="missions" />
          <Stack.Screen name="tk-event" />
          <Stack.Screen name="tk-shop" />
          <Stack.Screen name="tk-chest" />
          <Stack.Screen name="battle-pass" />
          <Stack.Screen name="bp-chests" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="emergency-listings" />
          <Stack.Screen name="daily-duel" />
          <Stack.Screen name="car-quiz" />
          <Stack.Screen name="activities" />
          <Stack.Screen name="brokerage" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="market/index" />
          <Stack.Screen name="market/portfolio" />
          <Stack.Screen name="market/[brand]" />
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
          <Stack.Screen name="transaction-history" />
          <Stack.Screen name="review/[id]" />
          <Stack.Screen name="collections" />
          <Stack.Screen name="album" />
          <Stack.Screen name="gallery/manage" />
          <Stack.Screen name="gallery/dashboard" />
          <Stack.Screen name="gallery/[id]" />
          <Stack.Screen name="gallery/sell" />
          <Stack.Screen name="gallery/deals" />
          <Stack.Screen name="gallery/deal/[id]" />
          <Stack.Screen name="buy-requests" />
          <Stack.Screen name="buy-request/new" />
          <Stack.Screen name="wanted" />
          <Stack.Screen name="wanted/new" />
          <Stack.Screen name="garage-contest" />
          <Stack.Screen name="promote-listing" />
          <Stack.Screen name="legal" />
          <Stack.Screen name="leaderboard" />
          <Stack.Screen name="auctions" />
          <Stack.Screen name="auction/[id]" />
          <Stack.Screen name="auction-session/[id]" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="support/index" />
          <Stack.Screen name="support/[id]" />
              <Stack.Screen name="my-listings" />
              <Stack.Screen name="inventory" />
              <Stack.Screen name="galleries" />
              <Stack.Screen name="admin/access" />
            </Stack>
            <InspectionWatcher />
            <PushRegistrar />
            <ForegroundNotificationBanner />
            <AppResumeGate />

            <GuideOverlay />
          </AuthGate>
            <OfflineNotice />
          </GuideTargetProvider>
          </MinimumVersionGate>
        </ThemeProvider>
        </NetworkStatusProvider>
        </ConvexClientProvider>
      </LocaleProvider>
      </AppErrorBoundary>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
