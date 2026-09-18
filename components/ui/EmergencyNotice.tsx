import { View } from 'react-native';
import { LocalizedText as Text } from './LocalizedText';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { colors, spacing } from '@/constants/theme';
export function EmergencyNotice({ endsAt }: { endsAt: number }) {
  const now = useSecondNow();
  const seconds = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return <View style={{ backgroundColor: colors.primary, padding: spacing.md, gap: spacing.sm }}>
    <Text style={{ color: colors.ink, fontWeight: '800' }}>ACİL SATILIK · {seconds ? `${seconds} saniye kaldı` : 'Süre doldu'}</Text>
    <Text style={{ color: colors.ink }}>Ekspertiz, pazarlık ve rezervasyon yok. Beyan garanti değildir. Gerçek durum satın alma sonrası açılır.</Text>
  </View>;
}
