import type { ImageSourcePropType } from 'react-native';

import type { AvatarStyle } from '@/types/player';

// Metro statik görselleri derleme sırasında bulabilsin diye yollar açıkça yazılır.
const AVATAR_IMAGES: Partial<Record<AvatarStyle, ImageSourcePropType>> = {
  driver: require('../assets/images/avatars-v2/driver-male.png'),
  racer: require('../assets/images/avatars-v2/racer-male.png'),
  mechanic: require('../assets/images/avatars-v2/mechanic-male.png'),
  navigator: require('../assets/images/avatars-v2/navigator-male.png'),
  dealer: require('../assets/images/avatars-v2/dealer-male.png'),
  collector: require('../assets/images/avatars-v2/collector-male.png'),
  driver_female: require('../assets/images/avatars-v2/driver-female.png'),
  racer_female: require('../assets/images/avatars-v2/racer-female.png'),
  mechanic_female: require('../assets/images/avatars-v2/mechanic-female.png'),
  navigator_female: require('../assets/images/avatars-v2/navigator-female.png'),
  dealer_female: require('../assets/images/avatars-v2/dealer-female.png'),
  collector_female: require('../assets/images/avatars-v2/collector-female.png'),
  admin: require('../assets/images/avatars-v2/admin.png'),
};

export function avatarImage(style?: AvatarStyle | string): ImageSourcePropType | null {
  if (!style || style.startsWith('vehicle:')) return null;
  return AVATAR_IMAGES[style as AvatarStyle] ?? null;
}
