import { Image, ImageStyle, StyleProp } from 'react-native';

type Props = {
  size?: number;
};

// Yeni marka görselleri (2026-08 güncellemesi):
// - brandSymbol: dairesel amblem (araba + fiyat etiketi), 1:1 kare — küçük marka işareti.
// - brandHeader: amblem + "SARI ARABA" yazısı, ~3.2:1 geniş — login/başlık logosu.
const brandSymbol = require('../../assets/images/brand-symbol.png');
const brandHeader = require('../../assets/images/brand-header.png');

export function BrandMark({ size = 38 }: Props) {
  return (
    <Image
      accessibilityLabel="Sarı Araba logosu"
      resizeMode="contain"
      source={brandSymbol}
      style={{ width: size, height: size }}
    />
  );
}

export function BrandHeaderLogo({ height = 40, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  // brand-header oranı ~3.2:1. Yüksekliği verip genişliği orana göre ayarlıyoruz;
  // resizeMode="contain" ile her koşulda oranını korur.
  const imgHeight = height * 1.5;
  const imgWidth = imgHeight * 3.2;

  return (
    <Image
      accessibilityLabel="Sarı Araba logosu"
      resizeMode="contain"
      source={brandHeader}
      style={[{ width: imgWidth, height: imgHeight, marginLeft: -8 }, style]}
    />
  );
}
