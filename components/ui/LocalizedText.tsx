import { PixelRatio, Platform, StyleSheet, Text as NativeText, TextProps, TextStyle } from 'react-native';

import { useSettings } from '@/store/settings';

export function LocalizedText({ children, style, ...props }: TextProps) {
  const preferredFontScale = useSettings((state) => state.fontScale);
  const systemFontScale = PixelRatio.getFontScale();

  // Android already enlarges Text for the system font-size preference. Applying
  // the in-app preference on top of it made both values multiply and caused
  // headers/tab labels to overflow. Respect the larger preference once and keep
  // it within the same range exposed by the app's accessibility setting.
  const fontScale = Platform.OS === 'android'
    ? Math.max(preferredFontScale, Math.min(systemFontScale, 1.3))
    : preferredFontScale;

  // Kullanıcının seçtiği yazı boyutu çarpanını uygula (tek merkez → tüm uygulama).
  // Yalnızca açıkça tanımlı fontSize/lineHeight ölçeklenir; çarpan 1 ise dokunulmaz.
  let scaled: TextStyle | undefined;
  if (fontScale !== 1) {
    const flat = StyleSheet.flatten(style) as TextStyle | undefined;
    scaled = {};
    if (flat?.fontSize) scaled.fontSize = Math.round(flat.fontSize * fontScale);
    if (flat?.lineHeight) scaled.lineHeight = Math.round(flat.lineHeight * fontScale);
  }

  return (
    <NativeText
      {...props}
      allowFontScaling={Platform.OS === 'android' ? false : props.allowFontScaling}
      style={scaled ? [style, scaled] : style}
    >
      {children}
    </NativeText>
  );
}
