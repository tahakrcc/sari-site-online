import { AppModal as Modal } from '@/components/ui/AppModal';
import { ReactNode } from 'react';
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

export type Vehicle3DModalProps = {
  visible: boolean;
  onClose: () => void;
  brand?: string;
  model?: string;
  // Aracın kendi 3D slug'ı (admin'den yüklenen). Verilirse katalog eşlemesi yerine bu kullanılır.
  model3dSlug?: string;
  condition?: number;
};

// Platformdan bağımsız modal çerçevesi (three.js VEYA WebView import ETMEZ).
// Native/web sürümleri kendi görüntüleyicilerini `children` olarak geçer; böylece
// mobil bundle three.js yolunu, web bundle WebView yolunu hiç import etmez.
export function Vehicle3DShell({
  visible, onClose, brand, model, unavailable, ready, children,
}: {
  visible: boolean;
  onClose: () => void;
  brand?: string;
  model?: string;
  unavailable: boolean;
  ready: boolean;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{brand} {model}</Text>
            <Text style={styles.subtitle}>3D Görünüm · sürükleyerek döndür</Text>
          </View>
          <Pressable accessibilityLabel="3D görünümü kapat" onPress={onClose} style={styles.closeButton}>
            <AppIcon name="close" size={20} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.stage}>
          {visible && !unavailable ? children : null}

          {unavailable ? (
            <View style={styles.overlay}>
              <AppIcon name="close" size={28} color={colors.subtle} />
              <Text style={styles.overlayText}>Bu araç için 3D model bulunmuyor.</Text>
            </View>
          ) : !ready ? (
            <View style={styles.overlay} pointerEvents="none">
              <ActivityIndicator color={colors.brandBlue} />
              <Text style={styles.overlayText}>3D model yükleniyor…</Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  subtitle: { color: colors.muted, fontSize: 8, marginTop: 2 },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, backgroundColor: '#E9EBEE' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  overlayText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
});
