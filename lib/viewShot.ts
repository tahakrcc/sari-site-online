import { Platform } from 'react-native';

// react-native-view-shot Expo Go'da bulunmaz (özel native modül). Burada tembel
// (lazy) çağrılır: Expo Go'da fotoğraf yakalama özelliği çalışmaz ama uygulama
// çökmez — anlaşılır bir hata döner. Development build'de normal çalışır.
export async function captureRefSafe(ref: unknown, options?: Record<string, unknown>): Promise<string> {
  if (Platform.OS === 'web') {
    // Web'de react-native-view-shot findNodeHandle hatası verir.
    // 3D Canvas için DOM üzerinden ref'in içindeki canvas'ı buluyoruz.
    const domNode = (ref as any)?.current;
    let canvas: HTMLCanvasElement | null = null;
    if (domNode && typeof domNode.querySelector === 'function') {
      canvas = domNode.querySelector('canvas');
    }
    if (!canvas) {
      canvas = document.querySelector('canvas');
    }
    if (canvas) {
      if (typeof (canvas as any).__captureFrame === 'function') {
        return (canvas as any).__captureFrame();
      }
      return canvas.toDataURL('image/jpeg', 0.9);
    }
    throw new Error('Web ortamında fotoğraf çekilecek 3D sahne bulunamadı.');
  }
  let mod: { captureRef?: (r: unknown, o?: Record<string, unknown>) => Promise<string> } | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    mod = require('react-native-view-shot');
  } catch {
    mod = null;
  }
  if (!mod?.captureRef) {
    throw new Error('Fotoğraf yakalama bu sürümde kullanılamıyor (Expo Go). Development build gerekir.');
  }
  return mod.captureRef(ref, options);
}
