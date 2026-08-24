import { SvgXml } from 'react-native-svg';

import { avatarArtXml } from '@/data/avatarArt';

// Rol avatarını (SVG) çizer. Kaynak XML data/avatarArt'tan gelir (tek kaynak).
// PlayerAvatar bunu yuvarlatılmış/çerçeveli kabın içine yerleştirir.
export function AvatarArt({ style, size }: { style?: string; size?: number }) {
  const dimension = size ?? '100%';
  return <SvgXml xml={avatarArtXml(style)} width={dimension} height={dimension} />;
}
