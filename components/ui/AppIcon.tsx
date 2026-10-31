import { SymbolView, SymbolViewProps } from 'expo-symbols';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ColorValue, Platform, Text } from 'react-native';

type IconSpec = { ios: string; android: string; web: string };

const iconMap = {
  camera: { ios: 'camera', android: 'photo-camera', web: 'photo_camera' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  gift: { ios: 'gift', android: 'redeem', web: 'redeem' },
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  filter: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  cart: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' },
  car: { ios: 'car', android: 'directions_car', web: 'directions_car' },
  suv: { ios: 'mountain.2', android: 'terrain', web: 'terrain' },
  rare: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  location: { ios: 'location', android: 'location_on', web: 'location_on' },
  calendar: { ios: 'calendar', android: 'event', web: 'event' },
  road: { ios: 'road.lanes', android: 'route', web: 'route' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  left: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  down: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  up: { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' },
  right: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  refresh: { ios: 'arrow.triangle.2.circlepath', android: 'refresh', web: 'refresh' },
  wifiOff: { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' },
  shield: { ios: 'shield.checkered', android: 'verified_user', web: 'verified_user' },
  lock: { ios: 'lock.shield', android: 'lock', web: 'shield_lock' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  gallery: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
  message: { ios: 'message', android: 'chat_bubble_outline', web: 'chat_bubble_outline' },
  menu: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  warning: { ios: 'exclamationmark.shield', android: 'warning', web: 'warning' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
  verified: { ios: 'checkmark.seal', android: 'verified', web: 'verified' },
  info: { ios: 'info.circle', android: 'info_outline', web: 'info' },
  // Rozet simgeleri (data/badges.ts).
  crown: { ios: 'crown.fill', android: 'workspace_premium', web: 'workspace_premium' },
  key: { ios: 'key.fill', android: 'key', web: 'key' },
  flame: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  trophy: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
  diamond: { ios: 'diamond.fill', android: 'diamond', web: 'diamond' },
  chartUp: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' },
  duel: { ios: 'arrow.left.arrow.right', android: 'compare-arrows', web: 'compare_arrows' },
  dashboard: { ios: 'gauge.with.dots.needle.67percent', android: 'dashboard', web: 'dashboard' },
  list: { ios: 'list.bullet', android: 'view_list', web: 'view_list' },
  grid: { ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' },
  building: { ios: 'building.columns.fill', android: 'account_balance', web: 'account_balance' },
  map: { ios: 'map.fill', android: 'map', web: 'map' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
  megaphone: { ios: 'megaphone.fill', android: 'campaign', web: 'campaign' },
} satisfies Record<string, IconSpec>;

export type AppIconName = keyof typeof iconMap;

export function AppIcon({ name, size = 20, color }: { name: AppIconName; size?: number; color: ColorValue }) {
  const spec = iconMap[name];
  // Web'de Material Symbols ligatürü (+html.tsx'te font yüklenir).
  if (Platform.OS === 'web') {
    return (
      <Text
        selectable={false}
        // @ts-ignore - React Native Web supports className
        className="material-icons-web"
        style={{
          fontFamily: 'Material Symbols Outlined',
          fontSize: size,
          textAlign: 'center',
          color: color as string,
        }}
      >
        {spec.web}
      </Text>
    );
  }
  if (Platform.OS === 'android') {
    return (
      <MaterialIcons
        name={spec.android.replaceAll('_', '-') as React.ComponentProps<typeof MaterialIcons>['name']}
        size={size}
        color={color}
      />
    );
  }
  // iOS: SF Symbol.
  return (
    <SymbolView
      name={spec.ios as SymbolViewProps['name']}
      size={size}
      tintColor={color}
      type="monochrome"
      weight="light"
    />
  );
}
