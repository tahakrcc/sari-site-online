import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { setRuntimeLocale } from '@/lib/runtimeLocale';
import { logBackgroundError } from '@/lib/errors';

export type AppLocale = 'tr' | 'en';

const STORAGE_KEY = 'sari-site-locale';

const messages = {
  tr: {
    'language.title': 'Dilini seç',
    'language.subtitle': 'Oyunun ve rehberin dilini daha sonra ayarlardan değiştirebilirsin.',
    'language.turkish': 'Türkçe',
    'language.english': 'English',
    'language.continue': 'DEVAM ET',
    'auth.title': 'Sarı Site Online',
    'auth.signInSubtitle': 'Hesabına giriş yap',
    'auth.signUpSubtitle': 'Yeni oyuncu hesabını oluştur',
    'auth.email': 'E-POSTA',
    'auth.password': 'ŞİFRE',
    'auth.confirmPassword': 'ŞİFRE TEKRARI',
    'auth.displayName': 'GÖRÜNEN AD',
    'auth.city': 'İL',
    'auth.signIn': 'GİRİŞ YAP',
    'auth.signUp': 'KAYIT OL',
    'auth.toSignUp': 'Hesabın yok mu? Kayıt ol',
    'auth.toSignIn': 'Zaten hesabın var mı? Giriş yap',
    'auth.terms': 'Kullanıcı Sözleşmesi’ni okudum ve kabul ediyorum.',
    'auth.privacy': 'KVKK Aydınlatma Metni’ni okudum.',
    'auth.profileTitle': 'Oyuncu Profilini Oluştur',
    'auth.profileSubtitle': 'Piyasada görünecek oyuncu bilgilerin',
    'auth.start': 'OYUNA BAŞLA',
    'tabs.home': 'Ana Sayfa',
    'tabs.listings': 'İlanlar',
    'tabs.create': 'İlan Ver',
    'tabs.messages': 'Mesajlar',
    'tabs.profile': 'Profil',
    'contest.title': 'Haftanın Galerisi',
    'contest.heading': 'Haftalık Galeri Oylaması',
    'guide.next': 'İLERİ',
    'guide.skipStep': 'BU ADIMI GEÇ',
    'guide.finish': 'REHBERİ TAMAMLA',
  },
  en: {
    'language.title': 'Choose your language',
    'language.subtitle': 'You can change the game and guide language later in settings.',
    'language.turkish': 'Türkçe',
    'language.english': 'English',
    'language.continue': 'CONTINUE',
    'auth.title': 'Sarı Site Online',
    'auth.signInSubtitle': 'Sign in to your account',
    'auth.signUpSubtitle': 'Create your new player account',
    'auth.email': 'EMAIL',
    'auth.password': 'PASSWORD',
    'auth.confirmPassword': 'CONFIRM PASSWORD',
    'auth.displayName': 'DISPLAY NAME',
    'auth.city': 'PROVINCE',
    'auth.signIn': 'SIGN IN',
    'auth.signUp': 'CREATE ACCOUNT',
    'auth.toSignUp': 'New here? Create an account',
    'auth.toSignIn': 'Already have an account? Sign in',
    'auth.terms': 'I have read and accept the User Agreement.',
    'auth.privacy': 'I have read the Privacy Notice.',
    'auth.profileTitle': 'Create Your Player Profile',
    'auth.profileSubtitle': 'The player information shown in the marketplace',
    'auth.start': 'START PLAYING',
    'tabs.home': 'Home',
    'tabs.listings': 'Listings',
    'tabs.create': 'Sell',
    'tabs.messages': 'Messages',
    'tabs.profile': 'Profile',
    'contest.title': 'Gallery of the Week',
    'contest.heading': 'Weekly Gallery Vote',
    'guide.next': 'NEXT',
    'guide.skipStep': 'SKIP THIS STEP',
    'guide.finish': 'FINISH GUIDE',
  },
} as const;

type MessageKey = keyof typeof messages.tr;
type LocaleContextValue = {
  locale: AppLocale;
  ready: boolean;
  hasChosenLanguage: boolean;
  selectLocale: (locale: AppLocale) => Promise<void>;
  syncAccountLocale: (locale: AppLocale) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>('tr');
  const [ready, setReady] = useState(false);
  const [hasChosenLanguage, setHasChosenLanguage] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === 'tr' || stored === 'en') {
        setRuntimeLocale(stored);
        setLocale(stored);
        setHasChosenLanguage(true);
      }
    }).finally(() => setReady(true));
  }, []);

  const selectLocale = useCallback(async (next: AppLocale) => {
    setRuntimeLocale(next);
    setLocale(next);
    setHasChosenLanguage(true);
    await AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const syncAccountLocale = useCallback((next: AppLocale) => {
    setRuntimeLocale(next);
    setLocale(next);
    setHasChosenLanguage(true);
    AsyncStorage.setItem(STORAGE_KEY, next).catch((error) => logBackgroundError('locale-persist', error));
  }, []);

  const t = useCallback((key: MessageKey, params?: Record<string, string | number>) => {
    let value: string = messages[locale][key] ?? messages.tr[key];
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replaceAll(`{${name}}`, String(replacement));
    return value;
  }, [locale]);

  const value = useMemo(() => ({ locale, ready, hasChosenLanguage, selectLocale, syncAccountLocale, t }), [locale, ready, hasChosenLanguage, selectLocale, syncAccountLocale, t]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside LocaleProvider.');
  return value;
}
