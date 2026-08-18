import { forwardRef } from 'react';
import { TextInput as NativeTextInput, TextInputProps } from 'react-native';

import { translateRuntimeText } from '@/lib/localize';
import { useLocale } from '@/providers/LocaleProvider';

export const LocalizedTextInput = forwardRef<NativeTextInput, TextInputProps>(function LocalizedTextInput(props, ref) {
  const { locale } = useLocale();
  const translatedProps = {
    ...props,
    placeholder: props.placeholder ? translateRuntimeText(props.placeholder, locale) : props.placeholder,
    accessibilityLabel: props.accessibilityLabel ? translateRuntimeText(props.accessibilityLabel, locale) : props.accessibilityLabel,
    accessibilityHint: props.accessibilityHint ? translateRuntimeText(props.accessibilityHint, locale) : props.accessibilityHint,
  };
  return <NativeTextInput ref={ref} {...translatedProps} />;
});
