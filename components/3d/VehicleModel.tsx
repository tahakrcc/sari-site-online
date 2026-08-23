import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei/native';

import { acquireModel, releaseModel } from '@/lib/gltfCache';

// Varsayılan hedef araç uzunluğu (dünya birimi). Kategori verilmezse bu kullanılır.
const TARGET_FOOTPRINT = 4.2;

// Kategoriye göre gerçekçi ayak izi: motosiklet arabadan küçük, SUV/karavan/tekne
// daha büyük görünür. Tüm modelleri tek boya sıkıştırmak "araba motordan küçük"
// algısına yol açıyordu; gerçek boyut oranlarını korumak için kategori ölçeği.
const CATEGORY_FOOTPRINT: Record<string, number> = {
  motorcycle: 2.3,
  atv: 3.0,
  utv: 3.3,
  automobile: 4.2,
  electric: 4.2,
  classic: 4.2,
  suv: 4.9,
  commercial: 5.5,
  caravan: 6.2,
  marine: 6.8,
};

type Props = {
  // Yüklemeye hazır kaynak (yerel dosya URI'si veya remote URL). Canvas dışında çözülür.
  source: string;
  // Araç kategorisi — gerçekçi ölçek için hedef ayak izini belirler.
  category?: string;
  // Modele özel ek yaw (radyan). Otomatik hizalamadan sonra uygulanır; ters (180°)
  // bakan glb'leri düzeltmek için kullanılır (bkz. data/catalog vehicleModelYaw).
  headingOffset?: number;
  // Aracın hasar kondisyonu (0-100). 100 kusursuz, düştükçe pas/kirlenme efekti uygulanır.
  condition?: number;
};

// Convex'ten gelen glb'yi yükler, YÖNÜNÜ HİZALAR, ortalar, zemine oturtur ve tutarlı
// ölçeğe getirir. Meshy modelleri farklı eksenlere baktığından, aracın uzun ekseni
// her zaman X'e getirilir; böylece galeri vitrini ve ilan görünümü tutarlı olur.
// Renk uygulanmaz — modeller kendi baked görünümleriyle gelir.
export function VehicleModel({ source, category, headingOffset = 0, condition = 100 }: Props) {
  const { scene } = useGLTF(source);

  // Bellek yönetimi (#4): bu model ekranda olduğu sürece "kullanımda" işaretle;
  // ayrılınca bırak ki LRU tavanı aşılınca bellekten düşebilsin.
  useEffect(() => {
    acquireModel(source);
    return () => releaseModel(source);
  }, [source]);

  const normalized = useMemo(() => {
    // Aynı model birden çok yerde kullanılabildiği için klonla (paylaşılan sahneyi bozma).
    const clone = scene.clone(true);

    // Hasar efekti uygula (Kondisyon 100'den küçükse)
    if (condition < 100) {
      const damageFactor = 1 - (condition / 100); // 0 (yeni) - 1 (tamamen hasarlı)
      clone.traverse((child: any) => {
        if (child.isMesh && child.material) {
          // Materyali klonla ki paylaşılan objelerde yan etki yapmasın
          const mat = child.material.clone();

          // Pas/Kir rengine (kahverengimsi) kaydır (maksimum etki %70)
          if (mat.color) {
            const rustColor = new THREE.Color(0x5a4d41);
            mat.color.lerp(rustColor, damageFactor * 0.7);
          }

          // Matlığı artır, yansımayı azalt
          if (mat.roughness !== undefined) {
            mat.roughness = THREE.MathUtils.lerp(mat.roughness, 1.0, damageFactor);
          }
          if (mat.metalness !== undefined) {
            mat.metalness = THREE.MathUtils.lerp(mat.metalness, 0.0, damageFactor);
          }

          child.material = mat;
        }
      });
    }

    clone.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(clone);
    let size = box.getSize(new THREE.Vector3());

    // Otomatik yön hizalama: aracın uzun ekseni Z'deyse 90° döndür ki her zaman X'e baksın
    // (yanlamasına/yamuk duran modelleri düzeltir). Ardından modele özel ek yaw uygulanır.
    let yaw = headingOffset;
    if (size.z > size.x) yaw += Math.PI / 2;
    if (yaw !== 0) {
      clone.rotation.y = yaw;
      clone.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(clone);
      size = box.getSize(new THREE.Vector3());
    }

    const center = box.getCenter(new THREE.Vector3());
    const footprint = Math.max(size.x, size.z) || 1;
    const target = (category && CATEGORY_FOOTPRINT[category]) || TARGET_FOOTPRINT;
    const scale = target / footprint;

    const group = new THREE.Group();
    clone.scale.setScalar(scale);
    // X/Z'de ortala, tabanı y=0'a otur (ContactShadows zemini ile hizalı).
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    group.add(clone);
    return group;
  }, [scene, headingOffset, category, condition]);

  return <primitive object={normalized} />;
}
