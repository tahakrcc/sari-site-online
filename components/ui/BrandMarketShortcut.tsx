import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { shortcutTheme } from '@/constants/shortcutTheme';
import { useSafeRouter } from '@/lib/navigation';
import { AppIcon } from './AppIcon';
import { LocalizedText as Text } from './LocalizedText';

export function BrandMarketShortcut({ inline = false }: { inline?: boolean }) {
  const router = useSafeRouter();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Marka borsasını aç"
      onPress={() => router.push('/market' as never)}
      style={({ pressed }) => [styles.button, inline && styles.inlineButton, pressed && styles.pressed, inline && pressed && styles.inlinePressed]}
    >
      <View style={[styles.iconWrap, inline && styles.iconDisc]}>
        <AppIcon name="chartUp" size={22} color={inline ? '#85DFC0' : colors.ink} />
      </View>
      <Text style={[styles.label, inline && styles.inlineLabel]}>{inline ? 'Borsa' : 'BORSA'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    bottom: 152,
    right: 12,
    zIndex: 30,
    elevation: 2,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D8BC52',
    backgroundColor: colors.surface,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
  },
  inlineButton: { width: 112, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, position: 'relative', bottom: 0, right: 0, backgroundColor: '#162F43', borderWidth: 1, borderColor: '#527086', shadowColor: '#102436', shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  inlineLabel: { color: shortcutTheme.foreground, fontWeight: '700', fontSize: 13, letterSpacing: 0, marginTop: 0 },
  inlinePressed: { backgroundColor: '#294A63', opacity: 0.9 },
  pressed: { transform: [{ scale: 0.96 }], borderColor: colors.primaryDark, backgroundColor: '#FFF9E5' },
  iconDisc: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  iconWrap: { alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.ink, fontSize: 7, fontWeight: '900', letterSpacing: 0.55, marginTop: 1 },
});
