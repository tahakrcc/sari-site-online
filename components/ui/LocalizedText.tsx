import { Children, ReactNode } from 'react';
import { StyleSheet, Text as NativeText, TextProps, TextStyle } from 'react-native';

import { translateRuntimeText } from '@/lib/localize';
import { useLocale } from '@/providers/LocaleProvider';
import { useSettings } from '@/store/settings';

function localizeChildren(children: ReactNode, locale: 'tr' | 'en'): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return translateRuntimeText(child, locale);
    if (Array.isArray(child)) return localizeChildren(child, locale);
    return child;
  });
}

export function LocalizedText({ children, style, ...props }: TextProps) {
  const { locale } = useLocale();
  const fontScale = useSettings((state) => state.fontScale);

  // Kullanıcının seçtiği yazı boyutu çarpanını uygula (tek merkez → tüm uygulama).
  // Yalnızca açıkça tanımlı fontSize/lineHeight ölçeklenir; çarpan 1 ise dokunulmaz.
  let scaled: TextStyle | undefined;
  if (fontScale !== 1) {
    const flat = StyleSheet.flatten(style) as TextStyle | undefined;
    scaled = {};
    if (flat?.fontSize) scaled.fontSize = Math.round(flat.fontSize * fontScale);
    if (flat?.lineHeight) scaled.lineHeight = Math.round(flat.lineHeight * fontScale);
  }

  return <NativeText {...props} style={scaled ? [style, scaled] : style}>{localizeChildren(children, locale)}</NativeText>;
}
