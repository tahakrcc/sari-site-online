import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useModelUrl } from '@/hooks/useVehicleModel';
import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { vehicleModelSlug } from '@/data/catalog';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

type Props = { model3d?: string; photoUrl?: string | null; title: string; brand?: string; model?: string };

export function AuctionVehicleStage({ model3d, photoUrl, title, brand, model }: Props) {
  const slug = model3d ?? vehicleModelSlug(brand, model);
  const url = useModelUrl(slug);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onLoaded = (loaded: boolean) => { clearTimeout(timeoutRef.current); setReady(loaded); setFailed(!loaded); };
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setReady(false);
    setFailed(false);
    if (!url) return;
    timeoutRef.current = setTimeout(() => setFailed(true), 10_000);
    return () => clearTimeout(timeoutRef.current);
  }, [url]);
  return <View style={styles.stage}>
    {!!url && !failed && <VehicleCanvas key={url} brand={brand} model={model} model3dSlug={slug} autoRotate quality="medium" backgroundColor="#F2F5F7" onReady={() => onLoaded(true)} onError={() => onLoaded(false)} />}
    {(!ready || failed) && (photoUrl ? <Image source={{ uri: photoUrl }} style={styles.photo} contentFit="contain" /> : <View style={styles.empty}><Text style={styles.label}>{title}</Text></View>)}
    {!!url && ready && !failed && <View pointerEvents="none" style={styles.tag}><Text style={styles.tagText}>3D · Döndür</Text></View>}
  </View>;
}

const styles = StyleSheet.create({
  stage: { height: 220, backgroundColor: '#F2F5F7', overflow: 'hidden' },
  photo: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, empty: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  label: { color: '#507082', fontWeight: '800' }, tag: { position: 'absolute', right: 12, bottom: 10, backgroundColor: '#fff', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 }, tagText: { fontSize: 10, color: '#06334B', fontWeight: '800' },
});
