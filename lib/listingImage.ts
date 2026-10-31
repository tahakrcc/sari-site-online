import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';
import { listingImageSize } from './listingImageSize';

export const LISTING_IMAGE_MAX_WIDTH = 1600;
export const LISTING_IMAGE_QUALITY = 0.78;

// İlan görselleri cihaza ait tam çözünürlüklü dosya olarak yüklenmez. Uzun kenarı
// makul bir boyuta indirip JPEG sıkıştırmak hem mobil yükleme süresini hem Convex
// storage/bandwidth tüketimini düşürür.
export async function prepareListingImage(uri: string) {
  const context = ImageManipulator.manipulate(uri);
  try {
    const { width, height } = await Image.getSize(uri);
    const target = listingImageSize(width, height, LISTING_IMAGE_MAX_WIDTH);
    if (target.width !== width || target.height !== height) context.resize(target);
    const rendered = await context.renderAsync();
    try {
      const saved = await rendered.saveAsync({
        compress: LISTING_IMAGE_QUALITY,
        format: SaveFormat.JPEG,
      });
      return { uri: saved.uri, contentType: 'image/jpeg' as const };
    } finally {
      rendered.release();
    }
  } finally {
    context.release();
  }
}
