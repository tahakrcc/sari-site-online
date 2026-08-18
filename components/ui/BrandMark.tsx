import { Image } from 'react-native';

type Props = {
  size?: number;
};

const symbol = require('../../assets/images/brand-symbol.png');
const headerWordmark = require('../../assets/images/brand-header.png');

export function BrandMark({ size = 38 }: Props) {
  return (
    <Image
      accessibilityLabel="Sarı Site Online logosu"
      resizeMode="contain"
      source={symbol}
      style={{ width: size, height: size }}
    />
  );
}

export function BrandHeaderLogo({ height = 40 }: { height?: number }) {
  return (
    <Image
      accessibilityLabel="Sarı Site logosu"
      resizeMode="contain"
      source={headerWordmark}
      style={{ width: height * 3.625, height }}
    />
  );
}
