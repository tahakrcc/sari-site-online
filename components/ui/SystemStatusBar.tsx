import { useEffect, useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Battery from 'expo-battery';
import { colors } from '@/constants/theme';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

export function SystemStatusBar() {
  const insets = useSafeAreaInsets();
  // Android displays its real clock, battery and notifications above this spacer.
  if (Platform.OS === 'android') return <View style={{ height: insets.top, backgroundColor: '#000000' }} />;
  return <CustomStatusBar />;
}

function CustomStatusBar() {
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
        if (!isMounted) return;
        if (isAvailable) {
          const level = await Battery.getBatteryLevelAsync();
          if (!isMounted) return;
          if (level !== -1) setBatteryLevel(level);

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

    const updateTime = () => {
      if (isMounted) {
        setTime(new Intl.DateTimeFormat(runtimeLocaleTag(), {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date()));
      }
    };
    updateTime();
    const timeInterval = setInterval(updateTime, 30_000);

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
        <View style={styles.right}>
          <Text style={styles.time}>{time}</Text>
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
    backgroundColor: '#000000', // Match MarketHeader background
    zIndex: 9999,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 4,
    height: 24, // Thinner height
  },
  time: {
    color: colors.surface,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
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
