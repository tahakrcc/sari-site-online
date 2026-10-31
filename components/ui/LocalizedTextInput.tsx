import { forwardRef } from 'react';
import { StyleSheet, TextInput as NativeTextInput, TextInputProps, TextStyle } from 'react-native';
import { useAppFontScale } from '@/hooks/useAppFontScale';

export const LocalizedTextInput = forwardRef<NativeTextInput, TextInputProps>(function LocalizedTextInput({ style, ...props }, ref) {
  const scale = useAppFontScale(props.allowFontScaling !== false, props.maxFontSizeMultiplier ?? undefined);
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = Math.round((flat.fontSize ?? 14) * scale);
  const lineHeight = flat.lineHeight === undefined ? undefined : Math.round(flat.lineHeight * scale);
  const top = flat.paddingTop ?? flat.paddingVertical ?? flat.padding ?? 0;
  const bottom = flat.paddingBottom ?? flat.paddingVertical ?? flat.padding ?? 0;
  const padding = (typeof top === 'number' ? top : 0) + (typeof bottom === 'number' ? bottom : 0);
  const border = (flat.borderTopWidth ?? flat.borderWidth ?? 0) + (flat.borderBottomWidth ?? flat.borderWidth ?? 0);
  const requiredHeight = Math.ceil(Math.max(lineHeight ?? 0, fontSize * 1.5) + padding + border);
  const minHeight = Math.max(typeof flat.minHeight === 'number' ? flat.minHeight : 0, typeof flat.height === 'number' ? flat.height : 0, requiredHeight);
  const scaled: TextStyle = { minWidth: 0, fontSize, ...(lineHeight !== undefined ? { lineHeight } : {}), minHeight };
  if (typeof flat.height === 'number') scaled.height = undefined;
  if (typeof flat.maxHeight === 'number') scaled.maxHeight = Math.max(flat.maxHeight, minHeight);
  return <NativeTextInput {...props} ref={ref} allowFontScaling={false} style={[style, scaled]} />;
});
