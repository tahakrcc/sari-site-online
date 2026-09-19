import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { logBackgroundError } from '@/lib/errors';

export type AppLocale = 'tr';

const STORAGE_KEY = 'sari-araba-locale';

const messages = {
    'auth.title': 'Sarı Araba',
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
} as const;

type MessageKey = keyof typeof messages;
type LocaleContextValue = {
  locale: AppLocale;
  ready: boolean;
  hasChosenLanguage: boolean;
  selectLocale: (locale: AppLocale) => Promise<void>;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  // Uygulama yalnızca Türkçe. Dil seçimi kaldırıldı; her zaman 'tr'.
  const [locale] = useState<AppLocale>('tr');
  const ready = true; // Tek dil sabit; diskten okunacak bir tercih yok.
  const hasChosenLanguage = true;

  useEffect(() => {
    // Eski dil tercihini Türkçe'ye sabitle.
    AsyncStorage.setItem(STORAGE_KEY, 'tr').catch((error) => logBackgroundError('locale-persist', error));
  }, []);

  const selectLocale = useCallback(async (_next: AppLocale) => {
    await AsyncStorage.setItem(STORAGE_KEY, 'tr');
  }, []);

  const t = useCallback((key: MessageKey, params?: Record<string, string | number>) => {
    let value: string = messages[key];
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replaceAll(`{${name}}`, String(replacement));
    return value;
  }, [locale]);

  const value = useMemo(() => ({ locale, ready, hasChosenLanguage, selectLocale, t }), [locale, ready, hasChosenLanguage, selectLocale, t]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside LocaleProvider.');
  return value;
}
