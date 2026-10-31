// Web ve native WebView aynı geometriyi üretir. Fonksiyon derlenip native
// WebView'e gömüldüğü için gövdesi dış değişkenlere bağımlı olmamalıdır.
export function createGalleryPhotoStudio(THREE: typeof import('three'), galleryName?: string) {
  const root = new THREE.Group();
  root.name = 'GalleryPhotoStudio';
  const wall = new THREE.MeshBasicMaterial({ color: '#090A0C' });
  const trim = new THREE.MeshStandardMaterial({ color: '#D8AF30', metalness: 0.55, roughness: 0.28 });
  const floor = new THREE.MeshStandardMaterial({ color: '#151719', roughness: 0.65 });
  const platform = new THREE.MeshStandardMaterial({ color: '#292D30', metalness: 0.35, roughness: 0.32 });
  const letterMaterial = new THREE.MeshStandardMaterial({ color: '#F5F6F3', metalness: 0.24, roughness: 0.35 });
  const addBox = (width: number, height: number, depth: number, x: number, y: number, z: number, material: import('three').Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  addBox(30, 0.16, 30, 0, -0.35, 0, floor);
  // Duvar, dönen kameranın erişebileceği yarıçapın gerisinde kalır.
  addBox(26, 11, 0.3, 0, 4.8, -13, wall);
  addBox(26, 0.08, 0.35, 0, 0.1, -12.8, trim);
  // Yükseltilmiş döner platform: araç ayakları y=0.12 seviyesinde durur.
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.55, 4.55, 0.28, 72), platform);
  base.position.set(0, -0.04, 0);
  base.receiveShadow = true;
  root.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.51, 0.045, 8, 72), trim);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.11;
  root.add(rim);

  // İsim duvara ayrı ayrı kabartma harflerle yerleşir; düz tabela yoktur.
  addBox(13, 0.045, 0.18, 0, 3.15, -12.76, trim);
  const label = (galleryName?.trim() || 'GALERİ').toLocaleUpperCase('tr-TR').slice(0, 40);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 84;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) {
      let fontSize = 66;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      do {
        context.font = `900 ${fontSize}px sans-serif`;
        if (context.measureText(label).width <= 472) break;
        fontSize -= 1;
      } while (fontSize > 22);
      context.fillStyle = '#FFFFFF';
      context.fillText(label, 256, 40, 472);
      const { data } = context.getImageData(0, 0, 512, 84);
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] >= 90) count += 1;
      const unit = 12 / 512;
      const letters = new THREE.InstancedMesh(new THREE.BoxGeometry(unit * 1.04, unit * 1.04, 0.3), letterMaterial, count);
      const matrix = new THREE.Matrix4();
      let index = 0;
      for (let y = 0; y < 84; y += 1) {
        for (let x = 0; x < 512; x += 1) {
          if (data[(y * 512 + x) * 4 + 3] < 90) continue;
          matrix.makeTranslation((x - 255.5) * unit, 4.2 + (41.5 - y) * unit, -12.73);
          letters.setMatrixAt(index++, matrix);
        }
      }
      letters.instanceMatrix.needsUpdate = true;
      letters.castShadow = true;
      root.add(letters);
    }
  }

  const whiteLight = new THREE.MeshStandardMaterial({ color: '#FFFFFF', emissive: '#FFFFFF', emissiveIntensity: 2.8 });
  [-7.6, 7.6].forEach((x) => {
    addBox(0.12, 7.7, 0.18, x, 4.05, -12.76, whiteLight);
    addBox(2.5, 0.1, 0.7, x * 0.55, 8.2, -4.8, whiteLight);
  });
  return root;
}
