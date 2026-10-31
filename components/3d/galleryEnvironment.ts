import * as T from 'three';

// Lightweight exterior shared by native and preview scenes: shared materials, no downloaded textures.
export function addGalleryEnvironment(scene: T.Scene, renderer: T.WebGLRenderer, sun: T.DirectionalLight) {
  scene.background = new T.Color('#cbdfe9');
  scene.fog = new T.Fog('#cbdfe9', 95, 210);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  sun.color.set('#fff3dd'); sun.intensity = 2.4;
  sun.position.set(-18, 32, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left:-40, right:40, top:40, bottom:-40, near:1, far:100 });
  sun.shadow.normalBias = .04;
  const root = new T.Group(); root.name = 'Galeri_Cevresi'; scene.add(root);
  const mat = (color: string) => new T.MeshStandardMaterial({ color, roughness: .95 });
  const asphalt = mat('#555e65'), pavement = mat('#c6c6bc'), paint = mat('#e9e5d6');
  const grass = mat('#83967a'), wall = mat('#aeb9b7'), bark = mat('#796650'), leaves = mat('#637e63');
  function box(name: string, size: [number, number, number], pos: [number, number, number], material: T.Material) {
    const mesh = new T.Mesh(new T.BoxGeometry(...size), material);
    mesh.name=name; mesh.position.set(...pos); mesh.receiveShadow=true; mesh.castShadow=true; root.add(mesh); return mesh;
  }
  box('Uzak_zemin',[400,.1,400],[0,-.22,0],grass);
  box('Asfalt_avlu',[50,.12,46],[0,-.12,6],asphalt);
  box('Arka_kaldirim',[40,.16,2],[0,-.015,-9.6],pavement);
  box('Sag_kaldirim',[2,.16,28],[18,-.015,3],pavement);
  box('Sol_kaldirim',[2,.16,28],[-19,-.015,3],pavement);
  box('Yaya_yolu',[18,.12,1.1],[7.5,-.015,7.1],pavement);
  for (const x of [0,5,10,15]) box('Park_cizgisi',[.09,.015,5.4],[x,-.04,11],paint);
  for (const x of [2.5,7.5,12.5]) box('Park_sonu',[4.9,.015,.09],[x,-.04,13.7],paint);
  // Keep the garage approach entirely clear.
  box('Arka_duvar',[41,1.1,.25],[0,.5,-11.5],wall);
  box('Sol_sinir',[.25,1.1,22],[-21,.5,-.5],wall);
  box('Sag_sinir',[.25,1.1,22],[21,.5,-.5],wall);
  for (const [x,z] of [[-19,-8],[19,-8],[-19,10],[19,10]]) {
    box('Agac_adasi',[1.8,.2,1.8],[x,.04,z],pavement);
    const trunk=new T.Mesh(new T.CylinderGeometry(.14,.22,2.5,6),bark);
    trunk.position.set(x,1.3,z);trunk.castShadow=true;root.add(trunk);
    const crown=new T.Mesh(new T.IcosahedronGeometry(1.35,1),leaves);
    crown.position.set(x,3,z);crown.scale.y=1.25;crown.castShadow=true;root.add(crown);
  }
  for(let x=-22;x<24;x+=5) box('Yol_seridi',[2.5,.015,.1],[x,-.04,23],paint);
  return root;
}
