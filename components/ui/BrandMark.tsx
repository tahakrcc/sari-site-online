import { Image, ImageStyle, StyleProp } from 'react-native';

type Props = {
  size?: number;
};

const newLogo = require('../../assets/images/logo-sari-araba-yeni.png');

export function BrandMark({ size = 38 }: Props) {
  return (
    <Image
      accessibilityLabel="Sarı Araba logosu"
      resizeMode="contain"
      source={newLogo}
      style={{ width: size * 2, height: size }}
    />
  );
}

export function BrandHeaderLogo({ height = 40, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  // Görselin oranı tam olarak 2:1 (1774x887). Bu oranı koruyarak boyut veriyoruz.
  const imgHeight = height * 1.5; // 60
  const imgWidth = imgHeight * 2; // 120

  return (
    <Image
      accessibilityLabel="Sarı Araba logosu"
      resizeMode="contain"
      source={newLogo}
      style={[{ width: imgWidth, height: imgHeight, marginLeft: -8 }, style]}
    />
  );
}
