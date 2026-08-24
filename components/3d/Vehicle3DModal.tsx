import { Modal, View, Pressable, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { VehicleCanvas } from './VehicleCanvas';
import { WebViewVehicleViewer } from './WebViewVehicleViewer';
import { vehicleModelSlug } from '@/data/catalog';
import { useVehicleModelSource, useModelUrl } from '@/hooks/useVehicleModel';
import { colors, spacing } from '@/constants/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  brand?: string;
  model?: string;
  // Aracın kendi 3D slug'ı (admin'den yüklenen). Verilirse katalog eşlemesi yerine bu kullanılır.
  model3dSlug?: string;
  condition?: number;
};

// Tam ekran, İSTEĞE BAĞLI 3D görüntüleyici. Model (glb) yalnızca modal açıkken
// Convex'ten indirilir/render edilir — hiçbir ekran açılışında otomatik yüklenmez.
export function Vehicle3DModal({ visible, onClose, brand, model, model3dSlug, condition }: Props) {
  const slug = model3dSlug ?? vehicleModelSlug(brand, model);
  // Web'de r3f Canvas (yerel dosya), native'de WebView + model-viewer (Convex URL).
  // Kaynak yalnızca modal açıkken çözülür (kapalıyken indirme yok).
  const isWeb = Platform.OS === 'web';
  const source = useVehicleModelSource(visible && isWeb ? slug : undefined);
  const remoteUrl = useModelUrl(visible && !isWeb ? slug : undefined);
  const unavailable = visible && slug === undefined;
  const ready = isWeb ? !!source : !!remoteUrl;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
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
          {visible && !unavailable ? (
            isWeb ? (
              <VehicleCanvas brand={brand} model={model} model3dSlug={model3dSlug} condition={condition} autoRotate quality="high" />
            ) : (
              <WebViewVehicleViewer glbUrl={remoteUrl} />
            )
          ) : null}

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
      </View>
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
