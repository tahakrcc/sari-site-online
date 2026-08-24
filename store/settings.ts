import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Cihaz başına oyun hissi ayarları (titreşim, ses, kutlama animasyonları, yazı boyutu).
// Sunucuda değil, cihazda saklanır — hesaba bağlı değildir.

const HAPTICS_KEY = 'settings.haptics';
const SOUND_KEY = 'settings.sound';
const FONT_SCALE_KEY = 'settings.fontScale';

// Yazı boyutu çarpanları (Normal / Büyük / Daha Büyük).
export const FONT_SCALES = [1, 1.15, 1.3] as const;
const isFontScale = (v: number): boolean => FONT_SCALES.includes(v as (typeof FONT_SCALES)[number]);

type SettingsState = {
  // Dokunsal geri bildirim (titreşim).
  haptics: boolean;
  // Ses efektleri.
  sound: boolean;
  // Kutlama animasyonları (satış, seviye atlama vb.).
  fontScale: number;
  ready: boolean;
  setHaptics: (on: boolean) => void;
  setSound: (on: boolean) => void;
  setFontScale: (scale: number) => void;
  loadSettings: () => Promise<void>;
};

const persistBool = (key: string, value: boolean) => {
  AsyncStorage.setItem(key, value ? '1' : '0').catch(() => {});
};

export const useSettings = create<SettingsState>((set) => ({
  haptics: true,
  sound: true,
  fontScale: 1,
  ready: false,
  setHaptics: (on) => { set({ haptics: on }); persistBool(HAPTICS_KEY, on); },
  setSound: (on) => { set({ sound: on }); persistBool(SOUND_KEY, on); },
  setFontScale: (scale) => { set({ fontScale: scale }); AsyncStorage.setItem(FONT_SCALE_KEY, String(scale)).catch(() => {}); },
  loadSettings: async () => {
    try {
      const [haptics, sound, fontScale] = await Promise.all([
        AsyncStorage.getItem(HAPTICS_KEY),
        AsyncStorage.getItem(SOUND_KEY),
        AsyncStorage.getItem(FONT_SCALE_KEY),
      ]);
      const parsedScale = fontScale ? Number(fontScale) : 1;
      set({
        haptics: haptics === null ? true : haptics === '1',
        sound: sound === null ? true : sound === '1',
        fontScale: isFontScale(parsedScale) ? parsedScale : 1,
        ready: true,
      });
    } catch {
      set({ ready: true });
    }
  },
}));
