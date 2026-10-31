import { useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModularGallery } from './modularGalleryLoader';
import { addGalleryEnvironment } from './galleryEnvironment';
import { galleryVisualPackage, galleryVisualState } from '@/shared/galleryVisual';
import type { GalleryBuildingState } from '@/shared/galleryBuilding';
export { getGalleryTier } from './galleryTier';
type Props = { tier: 1 | 2 | 3; name: string; monogram?: string; customizationIds?: string[]; showSignage?: boolean; buildingState?: GalleryBuildingState };

// All web gallery surfaces share the same asset package as the native viewer.
export function GalleryBuilding({ name, customizationIds = [], buildingState, showSignage = true }: Props) {
  const { scene, gl, invalidate } = useThree();
  const [root, setRoot] = useState<THREE.Object3D | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const stateKey = JSON.stringify(galleryVisualState(buildingState, customizationIds));
  useEffect(() => {
    let closed = false;
    let loaded: Awaited<ReturnType<typeof loadModularGallery>> | undefined;
    const previousBackground = scene.background, previousFog = scene.fog;
    const sun = new THREE.DirectionalLight(); scene.add(sun);
    const environment = addGalleryEnvironment(scene, gl, sun);
    environment.scale.setScalar(.65); environment.position.set(-5.07, 0, -5.15);
    const pkg = galleryVisualPackage();
    setRoot(null); setError(null);
    void loadModularGallery(new GLTFLoader(), pkg.assets, pkg.resources, JSON.parse(stateKey), showSignage ? name : '').then(result => {
      if (closed) { result.dispose(); return; }
      loaded = result; result.root.scale.setScalar(.65); result.root.position.set(-5.07, 0, -5.15);
      setRoot(result.root); invalidate();
    }).catch(reason => { if (!closed) setError(reason instanceof Error ? reason : new Error('Galeri yüklenemedi')); });
    return () => {
      closed = true; loaded?.dispose(); scene.remove(environment, sun); sun.dispose();
      const materials = new Set<THREE.Material>();
      environment.traverse(object => { const mesh = object as THREE.Mesh; mesh.geometry?.dispose(); if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => materials.add(m)); });
      materials.forEach(m => m.dispose()); scene.background = previousBackground; scene.fog = previousFog;
    };
  }, [scene, gl, invalidate, stateKey, name, showSignage]);
  if (error) throw error;
  return root ? <primitive object={root} dispose={null} /> : null;
}
