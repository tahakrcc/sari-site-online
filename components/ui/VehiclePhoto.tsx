import { memo } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { localAsset } from '@/lib/localAsset';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius } from '@/constants/theme';

type Props = {
  // İlan (mediaStorageIds) veya araç katalog fotoğraflarının çözülmüş URL'leri.
  photoUrls?: string[];
  compact?: boolean;
  // Fotoğraf yokken yer tutucuda gösterilecek kısa etiket (ör. "ATV", "Fotoğraf yok").
  label?: string;
  style?: StyleProp<ViewStyle>;
  resizeMode?: 'cover' | 'contain';
};

// İlan/araç görselini gösterir: gerçek fotoğraf varsa ilk fotoğrafı (cover),
// yoksa nötr bir yer tutucu (gri zemin + kamera ikonu). Eski 2D araç çizimi
// (VehicleArtwork) bu bileşenle değiştirildi — her yerde gerçek ilan fotoğrafı.
export const VehiclePhoto = memo(function VehiclePhoto({ photoUrls, compact = false, label, style, resizeMode = 'cover' }: Props) {
  const uri = localAsset(photoUrls?.[0]);
  return (
    <View style={[styles.canvas, compact && styles.canvasCompact, style]}>
      {uri ? (
        // expo-image: memory-disk cache (ikinci açılışta yeniden indirmez) + görüntülenen
        // boyuta göre decode (liste kartında tam çözünürlük decode edilmez) + recycle anahtarı.
        <Image
          source={{ uri }}
          contentFit={resizeMode}
          cachePolicy="memory-disk"
          recyclingKey={uri}
          priority={compact ? 'high' : 'normal'}
          transition={compact ? 0 : 80}
          style={styles.image}
        />
      ) : (
        <View style={styles.placeholder}>
          <AppIcon name="car" size={compact ? 20 : 30} color={colors.subtle} />
          {label ? <Text style={styles.label}>{label}</Text> : null}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  canvas: {
    height: 168,
    width: '100%',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9EBEE',
  },
  canvasCompact: { height: 94, width: 116, borderRadius: radius.sm },
  image: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { color: '#747B80', fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
});
