import { useAction, useConvex, useMutation } from 'convex/react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { captureRefSafe as captureRef } from '@/lib/viewShot';

import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { systemListingCameraPoses } from '@/lib/systemListingPhotos';
import { VehicleCategory, VehicleColor } from '@/types/vehicle';

type Target = {
  kind: 'vehicle';
  gameId: string;
  vehicleGameId: string;
  brand: string;
  model: string;
  color: string;
  category: string;
};

type ActiveScene = {
  target: Target;
  cameraPosition: [number, number, number];
  photoNumber: number;
  photoCount: number;
};

export type SystemListingPhotoResult = { listingCount: number; photoCount: number };

export type SystemListingPhotoGeneratorHandle = {
  generateMissing: (onlyGameIds?: string[]) => Promise<SystemListingPhotoResult>;
  regenerateAll: () => Promise<SystemListingPhotoResult>;
};

const waitForScene = () => new Promise<void>((resolve) => setTimeout(resolve, 2500));

export const SystemListingPhotoGenerator = forwardRef<SystemListingPhotoGeneratorHandle>(function SystemListingPhotoGenerator(_, ref) {
  const convex = useConvex();
  const generateUploadUrl = useMutation(api.admin.generateSystemPhotoUploadUrl);
  const verifyAdminImage = useAction(api.imageProcessing.verifyAdminImage);
  const setListingPhotos = useMutation(api.admin.setSystemListingPhotos);
  const sceneRef = useRef<View>(null);
  const runningRef = useRef(false);
  const [active, setActive] = useState<ActiveScene | null>(null);
  const [completed, setCompleted] = useState(0);

  const generate = async (onlyGameIds?: string[], includeComplete = false) => {
      if (runningRef.current) throw new Error('Sistem fotoğraf üretimi zaten devam ediyor.');
      runningRef.current = true;
      setCompleted(0);
      let totalPhotos = 0;
      try {
        const missing = await convex.query(api.admin.systemListingsMissingPhotos, { includeComplete });
        const targets = (onlyGameIds?.length ? missing.filter((item) => onlyGameIds.includes(item.gameId)) : missing) as Target[];
        for (let listingIndex = 0; listingIndex < targets.length; listingIndex += 1) {
          const target = targets[listingIndex];
          const cameraPositions = systemListingCameraPoses(target.vehicleGameId);
          const storageIds: Id<'_storage'>[] = [];

          for (let photoIndex = 0; photoIndex < cameraPositions.length; photoIndex += 1) {
            setActive({ target, cameraPosition: [...cameraPositions[photoIndex]], photoNumber: photoIndex + 1, photoCount: cameraPositions.length });
            await waitForScene();
            if (!sceneRef.current) throw new Error('3D fotoğraf sahnesi hazırlanamadı.');
            const uri = await captureRef(sceneRef, {
              format: 'jpg',
              quality: 0.86,
              width: 960,
              height: 540,
              result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile',
            });
            const blob = await fetch(uri).then((response) => response.blob());
            const { uploadUrl, token } = await generateUploadUrl({ gameId: target.gameId });
            const uploadResponse = await fetch(uploadUrl, {
              method: 'POST',
              headers: { 'Content-Type': blob.type || 'image/jpeg' },
              body: blob,
            });
            if (!uploadResponse.ok) throw new Error(`${target.brand} ${target.model} fotoğrafı yüklenemedi.`);
            const payload = await uploadResponse.json();
            const storageId = payload.storageId as Id<'_storage'>;
            await verifyAdminImage({ token, storageId, purpose: 'system_listing_photo', targetKey: target.gameId });
            storageIds.push(storageId);
            totalPhotos += 1;
          }

          await setListingPhotos({ gameId: target.gameId, mediaStorageIds: storageIds });
          setCompleted(listingIndex + 1);
        }
        return { listingCount: targets.length, photoCount: totalPhotos };
      } finally {
        setActive(null);
        runningRef.current = false;
      }
  };

  useImperativeHandle(ref, () => ({
    generateMissing: (onlyGameIds) => generate(onlyGameIds, false),
    regenerateAll: () => generate(undefined, true),
  }));

  if (!active) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>SİSTEM FOTOĞRAFÇISI · {completed} İLAN TAMAMLANDI</Text>
      <Text style={styles.title}>{active.target.brand} {active.target.model}</Text>
      <Text style={styles.meta}>{active.photoNumber}/{active.photoCount}. açı hazırlanıyor</Text>
      <View ref={sceneRef} collapsable={false} style={styles.scene}>
        <VehicleCanvas
          key={`${active.target.gameId}-${active.photoNumber}`}
          color={active.target.color as VehicleColor}
          category={active.target.category as VehicleCategory}
          brand={active.target.brand}
          model={active.target.model}
          vehicleId={active.target.vehicleGameId}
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
