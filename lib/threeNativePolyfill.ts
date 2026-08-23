import { Platform } from 'react-native';

// three.js GLTFLoader, `createImageBitmap` TANIMLIYSA ImageBitmapLoader'a gider;
// bu, React Native'de desteklenmez ve doku (texture) yüklerken hataya yol açar.
// Tanımsız bırakınca GLTFLoader, @react-three/fiber/native'in expo-gl'e yamaladığı
// TextureLoader'ı kullanır. Bu dosya three yüklenmeden ÖNCE (kök layout'un en üstünde)
// import edilmelidir. NOT: Bu yalnızca HARİCİ/URL dokuları çözer; glb İÇİNE gömülü
// dokular Expo Go'da yine yüklenemez (bkz. VehicleCanvas fallback + dev build).
if (Platform.OS !== 'web') {
  const g = globalThis as unknown as { createImageBitmap?: unknown };
  if (g.createImageBitmap) g.createImageBitmap = undefined;
}
