import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Cihaz başına oyun hissi ayarları (titreşim, ses, kutlama animasyonları, yazı boyutu).
// Sunucuda değil, cihazda saklanır — hesaba bağlı değildir.

const HAPTICS_KEY = 'settings.haptics';
const SOUND_KEY = 'settings.sound';
const CELEBRATION_KEY = 'settings.celebration';
const FONT_SCALE_KEY = 'settings.fontScale';
const FONT_SCALE_VERSION_KEY = 'settings.fontScaleVersion';
const NOTIFICATIONS_KEY = 'settings.notifications';

// Yazı boyutu çarpanları (Normal / Büyük / Daha Büyük).
export const FONT_SCALES = [1, 1.15, 1.3] as const;
const isFontScale = (v: number): boolean => FONT_SCALES.includes(v as (typeof FONT_SCALES)[number]);

type SettingsState = {
  // Dokunsal geri bildirim (titreşim).
  haptics: boolean;
  // Ses efektleri.
  sound: boolean;
  // Kutlama efektleri (satın alma "SATIN ALINDI" damgası vb.).
  celebration: boolean;
  notifications: boolean;
  fontScale: number;
  ready: boolean;
  setHaptics: (on: boolean) => void;
  setSound: (on: boolean) => void;
  setCelebration: (on: boolean) => void;
  setNotifications: (on: boolean) => void;
  setFontScale: (scale: number) => void;
  loadSettings: () => Promise<void>;
};

const persistBool = (key: string, value: boolean) => {
  AsyncStorage.setItem(key, value ? '1' : '0').catch(() => {});
};

export const useSettings = create<SettingsState>((set) => ({
  haptics: true,
  sound: true,
  celebration: true,
  notifications: false,
  fontScale: FONT_SCALES[0],
  ready: false,
  setHaptics: (on) => { set({ haptics: on }); persistBool(HAPTICS_KEY, on); },
  setSound: (on) => { set({ sound: on }); persistBool(SOUND_KEY, on); },
  setCelebration: (on) => { set({ celebration: on }); persistBool(CELEBRATION_KEY, on); },
  setNotifications: (on) => { set({ notifications: on }); persistBool(NOTIFICATIONS_KEY, on); },
  setFontScale: (scale) => { set({ fontScale: scale }); AsyncStorage.multiSet([[FONT_SCALE_KEY, String(scale)], [FONT_SCALE_VERSION_KEY, '3']]).catch(() => {}); },
  loadSettings: async () => {
    try {
      const [haptics, sound, celebration, fontScale, notifications, fontScaleVersion] = await Promise.all([
        AsyncStorage.getItem(HAPTICS_KEY),
        AsyncStorage.getItem(SOUND_KEY),
        AsyncStorage.getItem(CELEBRATION_KEY),
        AsyncStorage.getItem(FONT_SCALE_KEY),
        AsyncStorage.getItem(NOTIFICATIONS_KEY),
        AsyncStorage.getItem(FONT_SCALE_VERSION_KEY),
      ]);
      const parsedScale = fontScale ? Number(fontScale) : FONT_SCALES[0];
      // v2 tüm seçenekleri %15 büyütmüştü; mevcut tercihi eski karşılığına döndür.
      const migratedScale = fontScaleVersion === '2'
        ? parsedScale === 1.45 ? 1.3 : parsedScale === 1.3 ? 1.15 : 1
        : parsedScale;
      if (fontScaleVersion !== '3') {
        AsyncStorage.multiSet([[FONT_SCALE_KEY, String(migratedScale)], [FONT_SCALE_VERSION_KEY, '3']]).catch(() => {});
      }
      set({
        haptics: haptics === null ? true : haptics === '1',
        sound: sound === null ? true : sound === '1',
        celebration: celebration === null ? true : celebration === '1',
        notifications: notifications === '1',
        fontScale: isFontScale(migratedScale) ? migratedScale : FONT_SCALES[0],
        ready: true,
      });
    } catch {
      set({ ready: true });
    }
  },
}));
