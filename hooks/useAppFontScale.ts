import { useWindowDimensions } from 'react-native';
import { useSettings } from '@/store/settings';

// Apply the larger preference once on both platforms, never multiply the two.
export function useAppFontScale(allowSystemScaling = true, maxSystemScale = 1.3) {
  const preferred = useSettings(state => state.fontScale);
  const { fontScale } = useWindowDimensions();
  const system = allowSystemScaling ? Math.min(fontScale, maxSystemScale > 0 ? maxSystemScale : 1.3) : 1;
  return Math.max(preferred, system);
}
