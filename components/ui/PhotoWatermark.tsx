import { StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

// İlan fotoğraflarında kullanılan tek ve yatay marka filigranı.
export function PhotoWatermark() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.wrap}
    >
      <View style={styles.diagonal}>
        <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={styles.text}>SARI SİTE ONLINE</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  diagonal: {
    width: '132%',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '34deg' }],
  },
  text: {
    color: 'rgba(255,209,0,0.54)',
    width: '100%',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 8,
    textAlign: 'center',
  },
});
