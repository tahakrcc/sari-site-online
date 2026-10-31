import { View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';

/** The same business identity is used in the profile and player directory. */
export function GalleryIdentityMark({ name, logoText, size = 54 }: {
  name: string;
  logoText?: string;
  size?: number;
}) {
  const monogram = logoText?.trim() || name.trim().slice(0, 2).toLocaleUpperCase('tr-TR');
  return <View accessibilityLabel={`${name} galeri logosu`} style={{ width: size, height: size, borderRadius: 8, borderWidth: 1, borderColor: colors.primaryDark, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
    <Text numberOfLines={1} style={{ color: colors.primary, fontSize: Math.round(size * 0.32), fontWeight: '900' }}>{monogram}</Text>
  </View>;
}
