import { Image, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, radius } from '@/constants/theme';

/** Keep the delete target in normal layout so scroll views cannot clip it. */
export function PhotoThumbnail({ uri, index, onRemove }: { uri: string; index: number; onRemove: () => void }) {
  return (
    <View style={styles.card}>
      <Image source={{ uri }} style={styles.image} accessibilityLabel={`${index + 1}. fotoğraf`} />
      <Pressable accessibilityRole="button" accessibilityLabel={`${index + 1}. fotoğrafı sil`} onPress={onRemove} style={styles.remove}>
        <Text style={styles.label}>Sil</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 100, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  image: { width: 98, height: 75, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  remove: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.danger, fontSize: 13, fontWeight: '700' },
});
