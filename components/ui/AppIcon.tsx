import { SymbolView, SymbolViewProps } from 'expo-symbols';
import lightWeight from 'expo-symbols/androidWeights/light';
import { ColorValue } from 'react-native';

const iconMap = {
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  gift: { ios: 'gift', android: 'redeem', web: 'redeem' },
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  filter: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  car: { ios: 'car', android: 'directions_car', web: 'directions_car' },
  suv: { ios: 'mountain.2', android: 'terrain', web: 'terrain' },
  rare: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  location: { ios: 'location', android: 'location_on', web: 'location_on' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  left: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  down: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  right: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  shield: { ios: 'shield.checkered', android: 'verified_user', web: 'verified_user' },
  lock: { ios: 'lock.shield', android: 'shield_lock', web: 'shield_lock' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  gallery: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
  message: { ios: 'message', android: 'chat_bubble_outline', web: 'chat_bubble_outline' },
  menu: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' },
  warning: { ios: 'exclamationmark.shield', android: 'warning', web: 'warning' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
  verified: { ios: 'checkmark.seal', android: 'verified', web: 'verified' },
  info: { ios: 'info.circle', android: 'info_outline', web: 'info' },
} satisfies Record<string, SymbolViewProps['name']>;

export type AppIconName = keyof typeof iconMap;

export function AppIcon({ name, size = 20, color }: { name: AppIconName; size?: number; color: ColorValue }) {
  return (
    <SymbolView
      name={iconMap[name]}
      size={size}
      tintColor={color}
      type="monochrome"
      weight={{ ios: 'light', android: lightWeight }}
    />
  );
}
