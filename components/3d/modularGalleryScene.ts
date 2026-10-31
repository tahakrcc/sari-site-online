import * as THREE from 'three';
import { galleryBuildingScene, GALLERY_FLOOR_HEIGHT } from '../../shared/galleryBuildingScene';
import type { GalleryBuildingState } from '../../shared/galleryBuilding';

type Assets = { ground: THREE.Object3D; upper: THREE.Object3D; roof: THREE.Object3D };

/** Shared Three scene for web and native WebView. Loaded assets remain caller-owned. */
export function createModularGalleryScene(assets: Assets) {
  const root = new THREE.Group();
  root.name = 'ModularGallery';
  const geometry = new Set<THREE.BufferGeometry>();
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0x858b8d, roughness: .9 });
  const edgeMaterial = new THREE.MeshStandardMaterial({ color: 0x30383c, roughness: .85 });
  const bannerMaterial = new THREE.MeshStandardMaterial({ color: 0x192329, roughness: .8 });
  const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xf0bd25, roughness: .55, emissive: 0x553500, emissiveIntensity: .25 });
  const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xffdb72, emissive: 0xffad22, emissiveIntensity: 1.4 });
  const wallNode = assets.ground.getObjectByName('Ana_Bina__wall_front') as THREE.Mesh | undefined;
  if (!wallNode?.material) throw new Error('Galeri cephe malzemesi bulunamadı');
  const wallMaterial = wallNode.material;
  let disposed = false;
  function clear() {
    root.clear();
    geometry.forEach(g => g.dispose());
    geometry.clear();
  }
  function box(parent: THREE.Object3D, size: number[], position: number[], material: THREE.Material | THREE.Material[], name?: string) {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    geometry.add(g);
    const mesh = new THREE.Mesh(g, material);
    if (name) mesh.name = name;
    mesh.position.set(position[0], position[1], position[2]);
    parent.add(mesh);
  }
  function update(state: GalleryBuildingState) {
    if (disposed) throw new Error('Galeri sahnesi kapatıldı');
    clear();
    const plan = galleryBuildingScene(state);
    const ground = assets.ground.clone(true);
    root.add(ground);
    for (const [name, visible] of Object.entries(plan.groundGroups)) {
      const group = ground.getObjectByName(name);
      if (group) group.visible = visible;
    }
    const closure = plan.mainSideClosure;
    box(ground, closure.size, closure.position, wallMaterial);
    for (const f of plan.wingFascia) {
      const x = (f.x0 + f.x1) / 2;
      for (const z of [f.z0, f.z1]) box(root, [f.x1-f.x0, f.height, f.thickness], [x,f.y,z], wallMaterial);
      box(root,[f.thickness,f.height,f.z1-f.z0],[f.x0,f.y,(f.z0+f.z1)/2],wallMaterial);
    }
    for (const instance of plan.upperInstances) {
      const upper = assets.upper.clone(true);
      upper.name = `${instance.section}-floor-${instance.floor}`;
      box(upper,closure.size,closure.position,wallMaterial);
      upper.position.set(instance.position[0],instance.position[1],instance.position[2]);
      upper.scale.set(instance.scale[0],instance.scale[1],instance.scale[2]);
      const accent = upper.getObjectByName('Ust_Kat_Kirmizi_Serit');
      if (accent) accent.visible = instance.showRedAccent;
      root.add(upper);
    }
    for (const cap of plan.roofCaps) box(root,cap.size,cap.position,roofMaterial);
    const top = plan.layout.floors * GALLERY_FLOOR_HEIGHT;
    for (const s of plan.activeSections) for (const z of [s.z0,s.z1]) {
      box(root,[s.x1-s.x0,.24,.12],[(s.x0+s.x1)/2,top+.29,z],edgeMaterial);
    }
    const left = plan.activeSections[plan.activeSections.length-1];
    box(root,[.12,.24,left.z1-left.z0],[left.x0,top+.29,(left.z0+left.z1)/2],edgeMaterial);
    box(root,[.12,.24,14.5],[15.13,top+.29,-.69],edgeMaterial);
    const roof = assets.roof.clone(true);
    roof.name = 'TopRoofDetails';
    roof.position.set(plan.roofDetailsOffset[0],plan.roofDetailsOffset[1],plan.roofDetailsOffset[2]);
    root.add(roof);
    const sign = ground.getObjectByName('05_Tabela');
    if (sign) {
      sign.scale.set(plan.sign.scaleX,plan.sign.scaleY,1);
      sign.position.set(plan.sign.centerX-7.8*plan.sign.scaleX,plan.sign.y-5.8*plan.sign.scaleY,0);
    }
    const equipped = new Set(state.equippedCustomizationIds ?? []);
    if (equipped.has('flag-pair')) {
      for (const x of [.15, 15.55]) {
        box(root, [.09, 4.2, .09], [x, 2.1, 7.5], edgeMaterial, 'Giriş Flaması Direği');
        box(root, [.7, 2.5, .08], [x + .36, 2.85, 7.5], bannerMaterial, 'Giriş Flaması');
        box(root, [.1, 2.5, .1], [x + .71, 2.85, 7.5], goldMaterial, 'Giriş Flaması Şeridi');
      }
    }
    if (equipped.has('roof-flag')) {
      box(root, [.1, 3.1, .1], [plan.sign.centerX, top + 1.55, -1], edgeMaterial, 'Çatı Bayrağı Direği');
      box(root, [1.8, .85, .08], [plan.sign.centerX + .95, top + 2.5, -1], goldMaterial, 'Çatı Bayrağı');
    }
    if (equipped.has('luxury-interior')) {
      // The old purchase ID now controls a visible exterior upgrade.
      for (const y of [1.1, 4.55]) {
        box(root, [13.5, .08, .12], [7.88, y, 7.12], lightMaterial, 'Cephe Aydınlatması');
      }
    }
    return plan;
  }
  return { root, update, dispose() {
    if (disposed) return;
    disposed = true;
    clear(); roofMaterial.dispose(); edgeMaterial.dispose(); bannerMaterial.dispose(); goldMaterial.dispose(); lightMaterial.dispose(); root.removeFromParent();
  } };
}
