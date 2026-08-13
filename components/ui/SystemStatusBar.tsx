import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Battery from 'expo-battery';
import { colors } from '@/constants/theme';
import { gameClock, gameDateNumeric, gameWeekday } from '@/data/gameTime';

export function SystemStatusBar() {
  const insets = useSafeAreaInsets();
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [time, setTime] = useState<string>('');

  useEffect(() => {
    let isMounted = true;
    let subscription: Battery.Subscription | null = null;

    // Initialize Battery
    const initBattery = async () => {
      try {
        if (Platform.OS === 'web') return; // expo-battery might crash on web
        
        const isAvailable = await Battery.isAvailableAsync();
        if (isAvailable) {
          const level = await Battery.getBatteryLevelAsync();
          if (isMounted && level !== -1) setBatteryLevel(level);

          if (Battery.addBatteryLevelListener) {
            subscription = Battery.addBatteryLevelListener(({ batteryLevel }) => {
              if (isMounted && batteryLevel !== -1) setBatteryLevel(batteryLevel);
            });
          }
        }
      } catch (e) {
        console.warn('Battery API error:', e);
      }
    };
    initBattery();

    // Initialize Game Time
    const updateTime = () => {
      const now = Date.now();
      if (isMounted) {
        // e.g. "11.05.2033 Çar 06:16"
        const shortDay = gameWeekday(now).slice(0, 3);
        setTime(`${gameDateNumeric(now)} ${shortDay} ${gameClock(now)}`);
      }
    };
    updateTime();
    const timeInterval = setInterval(updateTime, 1000);

    return () => {
      isMounted = false;
      if (subscription) subscription.remove();
      clearInterval(timeInterval);
    };
  }, []);

  // Top height adjustment
  // Make it very thin on web, but respect the device notch on iOS/Android
  const paddingTop = Platform.OS === 'web' ? 4 : Math.max(insets.top, 4);

  return (
    <View style={[styles.container, { paddingTop }]}>
      <View style={styles.content}>
        <Text style={styles.time}>{time}</Text>
        <View style={styles.right}>
          {batteryLevel !== null && (
            <Text style={styles.batteryText}>{Math.round(batteryLevel * 100)}%</Text>
          )}
          <View style={styles.batteryOutline}>
            <View
              style={[
                styles.batteryFill,
                { width: batteryLevel !== null ? `${Math.round(batteryLevel * 100)}%` : '100%' },
                batteryLevel !== null && batteryLevel <= 0.2 && styles.batteryLow,
              ]}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#2D2D2D', // Match MarketHeader background
    zIndex: 9999,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 4,
    height: 24, // Thinner height
  },
  time: {
    color: colors.surface,
    fontSize: 12, // Slightly smaller text
    fontWeight: '700',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  batteryText: {
    color: colors.surface,
    fontSize: 11,
    fontWeight: '700',
  },
  batteryOutline: {
    width: 22,
    height: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 3,
    padding: 1,
    justifyContent: 'center',
  },
  batteryFill: {
    height: '100%',
    backgroundColor: colors.surface,
    borderRadius: 1,
  },
  batteryLow: {
    backgroundColor: colors.primary, // Sarı uyarı
  },
});
