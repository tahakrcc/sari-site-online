import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Cihaz başına grafik/3D kalitesi (#3). Sunucuda değil, cihazda saklanır — zayıf bir
// telefon 'low' veya 'off' seçerken güçlü bir tablet 'high' kalabilir. 'off' seçilirse
// 3D görünümler yerine hafif bir yer tutucu gösterilir (pil/ısı/performans için).

export type GraphicsQuality = 'high' | 'medium' | 'low' | 'off';

const KEY = 'settings.graphicsQuality';
const isQuality = (v: unknown): v is GraphicsQuality =>
  v === 'high' || v === 'medium' || v === 'low' || v === 'off';

type SettingsState = {
  graphicsQuality: GraphicsQuality;
  ready: boolean;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  loadSettings: () => Promise<void>;
};

export const useSettings = create<SettingsState>((set) => ({
  graphicsQuality: 'medium',
  ready: false,
  setGraphicsQuality: (q) => {
    set({ graphicsQuality: q });
    AsyncStorage.setItem(KEY, q).catch(() => {});
  },
  loadSettings: async () => {
    try {
      const stored = await AsyncStorage.getItem(KEY);
      set({ graphicsQuality: isQuality(stored) ? stored : 'medium', ready: true });
    } catch {
      set({ ready: true });
    }
  },
}));

// Kalite sıralaması: kullanıcı ayarı, çağrı bazlı istenen kaliteyi TAVANLAR.
const rank: Record<Exclude<GraphicsQuality, 'off'>, number> = { low: 1, medium: 2, high: 3 };
export function effectiveQuality(
  requested: 'low' | 'medium' | 'high',
  setting: GraphicsQuality,
): 'low' | 'medium' | 'high' {
  if (setting === 'off') return 'low'; // 'off' ayrıca 3D'yi tamamen kapatır (çağrı yerinde kontrol edilir)
  const capped = Math.min(rank[requested], rank[setting]);
  return capped === 3 ? 'high' : capped === 2 ? 'medium' : 'low';
}
