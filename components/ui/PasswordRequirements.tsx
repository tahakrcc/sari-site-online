import { StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { passwordChecks } from '@/shared/passwordPolicy';

// Şifre oluştururken altta görünen canlı kontrol listesi. Her kural yazıldıkça
// kırmızıdan yeşile döner. Boş şifrede gösterilmez.
export function PasswordRequirements({ password }: { password: string }) {
  if (!password) return null;
  const checks = passwordChecks(password);
  return (
    <View style={styles.wrap}>
      {checks.map((check) => (
        <View key={check.id} style={styles.row}>
          <AppIcon name={check.ok ? 'verified' : 'close'} size={13} color={check.ok ? colors.success : colors.danger} />
          <Text style={[styles.label, { color: check.ok ? colors.success : colors.danger }]}>{check.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.sm, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 11, fontWeight: '600' },
});
