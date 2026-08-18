import { Children, ReactNode } from 'react';
import { Text as NativeText, TextProps } from 'react-native';

import { translateRuntimeText } from '@/lib/localize';
import { useLocale } from '@/providers/LocaleProvider';

function localizeChildren(children: ReactNode, locale: 'tr' | 'en'): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return translateRuntimeText(child, locale);
    if (Array.isArray(child)) return localizeChildren(child, locale);
    return child;
  });
}

export function LocalizedText({ children, ...props }: TextProps) {
  const { locale } = useLocale();
  return <NativeText {...props}>{localizeChildren(children, locale)}</NativeText>;
}
