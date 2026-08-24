import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { useInspectionTimers } from '@/store/inspection';
import { useInspectionMutations } from '@/hooks/api';
import { colors, spacing } from '@/constants/theme';
import { logBackgroundError } from '@/lib/errors';

// Ekspertiz süresi biten aracın raporunu, kullanıcı hangi ekranda olursa olsun (hatta
// ekspertiz ekranından çıkmış olsa bile) arka planda üretir ve bittiğinde tasarımlı
// bir bildirimle haber verir. Kök düzeyde (giriş yapılmış alanda) bir kez mount edilir.
export function InspectionWatcher() {
  const router = useRouter();
  const active = useInspectionTimers((s) => s.active);
  const clear = useInspectionTimers((s) => s.clear);
  const { runInspection } = useInspectionMutations();
  const firing = useRef<Set<string>>(new Set());
  const [, tick] = useState(0);
  const [readyId, setReadyId] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => tick((n) => (n + 1) % 1_000_000), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const now = Date.now();
    for (const [id, timer] of Object.entries(active)) {
      if (now - timer.startAt >= timer.durationMs && !firing.current.has(id)) {
        firing.current.add(id);
        runInspection({ listingGameId: id })
          .then(() => setReadyId(id))
          .catch((error) => logBackgroundError('inspection-complete', error))
          .finally(() => {
            clear(id);
            firing.current.delete(id);
          });
      }
    }
  });

  const openReport = () => {
    const id = readyId;
    setReadyId(null);
    if (id) router.push(`/listing/${id}`);
  };

  return (
    <Modal visible={readyId !== null} transparent animationType="fade" onRequestClose={() => setReadyId(null)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <AppIcon name="verified" size={30} color={colors.surface} />
          </View>
          <Text style={styles.title}>Ekspertiz tamamlandı</Text>
          <Text style={styles.message}>
            Aracın ekspertiz raporu hazır. Motor, şanzıman, kaporta, boyalı/değişen parça ve hasar kaydını ilan detayından inceleyebilirsin.
          </Text>
          <Pressable accessibilityLabel="Ekspertiz raporunu gör" onPress={openReport} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
            <AppIcon name="document" size={15} color={colors.ink} />
            <Text style={styles.primaryText}>Raporu Gör</Text>
          </Pressable>
          <Pressable accessibilityLabel="Kapat" onPress={() => setReadyId(null)} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryText}>Daha Sonra</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(6,12,18,0.6)' },
  card: { width: '100%', maxWidth: 380, alignItems: 'center', padding: spacing.xl, borderRadius: 16, backgroundColor: colors.surface, borderTopWidth: 4, borderTopColor: colors.primary },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.success },
  title: { marginTop: spacing.md, color: colors.ink, fontSize: 17, fontWeight: '900', textAlign: 'center' },
  message: { marginTop: spacing.sm, color: colors.muted, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, alignSelf: 'stretch', height: 48, marginTop: spacing.lg, borderRadius: 8, backgroundColor: colors.primary },
  primaryText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  secondary: { alignSelf: 'stretch', height: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  secondaryText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  pressed: { opacity: 0.75 },
});
