import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const LISTING_IMAGE_MAX_WIDTH = 1600;
export const LISTING_IMAGE_QUALITY = 0.78;

// İlan görselleri cihaza ait tam çözünürlüklü dosya olarak yüklenmez. Uzun kenarı
// makul bir boyuta indirip JPEG sıkıştırmak hem mobil yükleme süresini hem Convex
// storage/bandwidth tüketimini düşürür.
export async function prepareListingImage(uri: string) {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: LISTING_IMAGE_MAX_WIDTH, height: null });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress: LISTING_IMAGE_QUALITY,
    format: SaveFormat.JPEG,
  });
  return { uri: saved.uri, contentType: 'image/jpeg' as const };
}
