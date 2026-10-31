import { createContext, useContext } from 'react';
import { StyleSheet, Text as NativeText, TextProps, TextStyle } from 'react-native';
import { useAppFontScale } from '@/hooks/useAppFontScale';

const InsideText = createContext(false);

export function LocalizedText({ children, style, ...props }: TextProps) {
  const nested = useContext(InsideText);
  const scale = useAppFontScale(props.allowFontScaling !== false, props.maxFontSizeMultiplier ?? undefined);
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const scaled: TextStyle = {};
  // Unstyled root text uses RN's default 14; nested text inherits its parent's
  // already-scaled size rather than shrinking to 14 or multiplying it again.
  const baseSize = flat?.fontSize ?? (nested ? undefined : 14);
  if (baseSize !== undefined) scaled.fontSize = Math.round(baseSize * scale);
  if (flat?.lineHeight !== undefined) scaled.lineHeight = Math.round(flat.lineHeight * scale);
  return <NativeText {...props} allowFontScaling={false} style={[style, scaled]}>
    <InsideText.Provider value={true}>{children}</InsideText.Provider>
  </NativeText>;
}
