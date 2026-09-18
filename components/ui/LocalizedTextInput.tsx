import { forwardRef } from 'react';
import { TextInput as NativeTextInput, TextInputProps } from 'react-native';

export const LocalizedTextInput = forwardRef<NativeTextInput, TextInputProps>(function LocalizedTextInput(props, ref) {
  return <NativeTextInput {...props} ref={ref} maxFontSizeMultiplier={props.maxFontSizeMultiplier ?? 1.3} />;
});
