import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { gameClock, gameDateNumeric, gameWeekday } from '@/data/gameTime';

// Telefon durum çubuğu gibi: en üstte ince, yatay, küçük şerit.
export function GameClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={styles.line}>
      <Text style={styles.text}>{gameWeekday(now)}, {gameDateNumeric(now)}</Text>
      <Text style={styles.time}>{gameClock(now)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, height: 16 },
  text: { color: '#C9C9C9', fontSize: 9, fontWeight: '700', letterSpacing: 0.2 },
  time: { color: colors.surface, fontSize: 9, fontWeight: '900', letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
});
