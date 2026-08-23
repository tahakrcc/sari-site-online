import { useAction, useConvex, useMutation } from 'convex/react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { captureRefSafe as captureRef } from '@/lib/viewShot';

import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

// Her model için 4 sabit ilan açısı (ön-3/4, sağ yan, arka-3/4, ön).
const CAMERA_POSES: [number, number, number][] = [
  [-3.8, 2.2, 4.5],
  [4.9, 2.2, 0.4],
  [3.8, 2.2, -4.5],
  [0.4, 2.6, 5.2],
];

type Model = { id: string; brand: string; model: string; model3d: string; photoCount: number };
type ActiveScene = { model: Model; cameraPosition: [number, number, number]; photoNumber: number };

export type ModelPhotoResult = { modelCount: number; photoCount: number };
export type ModelPhotoGeneratorHandle = {
  generateMissing: () => Promise<ModelPhotoResult>;
  regenerateAll: () => Promise<ModelPhotoResult>;
  generateForModel: (catalogId: string) => Promise<ModelPhotoResult>;
};

const waitForScene = () => new Promise<void>((resolve) => setTimeout(resolve, 750));

export const ModelPhotoGenerator = forwardRef<ModelPhotoGeneratorHandle>(function ModelPhotoGenerator(_, ref) {
  const convex = useConvex();
  const generateUploadUrl = useMutation(api.vehicleModels.adminGenerateUploadUrl);
  const verifyAdminImage = useAction(api.imageProcessing.verifyAdminImage);
  const setPhotos = useMutation(api.catalog.setPhotos);
  const sceneRef = useRef<View>(null);
  const runningRef = useRef(false);
  const [active, setActive] = useState<ActiveScene | null>(null);
  const [completed, setCompleted] = useState(0);
  const [total, setTotal] = useState(0);

  const generate = async (filter: { onlyMissing: boolean } | { catalogId: string }): Promise<ModelPhotoResult> => {
    if (runningRef.current) throw new Error('Fotoğraf üretimi zaten sürüyor.');
    runningRef.current = true;
    setCompleted(0);
    let totalPhotos = 0;
    try {
      let models = (await convex.query(api.catalog.listForPhotos, 'onlyMissing' in filter ? { onlyMissing: filter.onlyMissing } : {})) as Model[];
      if ('catalogId' in filter) {
        models = models.filter((m) => m.id === filter.catalogId);
      }
      models = models.filter((m) => m.model3d);
      
      setTotal(models.length);
      for (let mi = 0; mi < models.length; mi += 1) {
        const model = models[mi];
        const storageIds: Id<'_storage'>[] = [];
        for (let pi = 0; pi < CAMERA_POSES.length; pi += 1) {
          setActive({ model, cameraPosition: CAMERA_POSES[pi], photoNumber: pi + 1 });
          await waitForScene();
          if (!sceneRef.current) throw new Error('3D sahne hazırlanamadı.');
          const uri = await captureRef(sceneRef, {
            format: 'jpg', quality: 0.95, width: 1280, height: 720,
            result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile',
          });
          const blob = await fetch(uri).then((r) => r.blob());
          const { uploadUrl, token } = await generateUploadUrl({ purpose: 'catalog_photo', targetKey: String(model.id) });
          const uploadRes = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
          if (!uploadRes.ok) throw new Error(`${model.brand} ${model.model} fotoğrafı yüklenemedi.`);
          const payload = await uploadRes.json();
          const storageId = payload.storageId as Id<'_storage'>;
          await verifyAdminImage({ token, storageId, purpose: 'catalog_photo', targetKey: String(model.id) });
          storageIds.push(storageId);
          totalPhotos += 1;
        }
        await setPhotos({ id: model.id as Id<'vehicleCatalog'>, storageIds });
        setCompleted(mi + 1);
      }
      return { modelCount: models.length, photoCount: totalPhotos };
    } finally {
      setActive(null);
      runningRef.current = false;
    }
  };

  useImperativeHandle(ref, () => ({
    generateMissing: () => generate({ onlyMissing: true }),
    regenerateAll: () => generate({ onlyMissing: false }),
    generateForModel: (catalogId: string) => generate({ catalogId }),
  }));

  if (!active) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>3D FOTOĞRAFÇISI · {completed}/{total} MODEL</Text>
      <Text style={styles.title}>{active.model.brand} {active.model.model}</Text>
      <Text style={styles.meta}>{active.photoNumber}/4. açı çekiliyor</Text>
      <View ref={sceneRef} collapsable={false} style={styles.scene}>
        <VehicleCanvas
          key={`${active.model.id}-${active.photoNumber}`}
          brand={active.model.brand}
          model={active.model.model}
          model3dSlug={active.model.model3d}
          autoRotate={false}
          controls={false}
          cameraPosition={active.cameraPosition}
          preserveDrawingBuffer
          style={styles.canvas}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { marginTop: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  eyebrow: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  title: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 4 },
  meta: { color: colors.muted, fontSize: 9, marginTop: 3, marginBottom: spacing.sm },
  scene: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden', backgroundColor: '#E9EBEE' },
  canvas: { width: '100%', height: '100%' },
});
