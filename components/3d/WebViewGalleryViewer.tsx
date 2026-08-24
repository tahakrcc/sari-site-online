import { useMemo } from 'react';
import { WebView } from 'react-native-webview';

// Native'de galeri 3D'sini bir WebView içinde three.js ile gösterir: temiz bir
// showroom (zemin + duvarlar + galeri adı afişi) ve gerçek vitrin araçları (dokulu
// glb'ler). three.js RN'de gömülü dokuları yükleyemediği için (Image API yok) tüm
// sahne tam tarayıcı motoru olan WebView'de çalışır. glb'ler Convex URL'sinden çekilir.

type Props = {
  carUrls: string[]; // vitrin araçlarının Convex glb URL'leri (sıralı)
  galleryName?: string;
  monogram?: string;
  tier?: 1 | 2 | 3;
  backgroundColor?: string;
};

const TIER_ACCENT: Record<number, string> = { 1: '#6C7A89', 2: '#4FC1E9', 3: '#F6C445' };

function buildHtml(carUrls: string[], name: string, monogram: string, accent: string, bg: string): string {
  const carsJson = JSON.stringify(carUrls);
  const safeName = name.replace(/[<>&"]/g, '').slice(0, 40);
  const safeMono = monogram.replace(/[<>&"]/g, '').slice(0, 3);
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${bg}}#c{width:100%;height:100%;display:block}</style>
<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}</script>
</head><body>
<canvas id="c"></canvas>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const CARS = ${carsJson};
const ACCENT = '${accent}';
const NAME = ${JSON.stringify(safeName)};
const MONO = ${JSON.stringify(safeMono)};

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color('${bg}');

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(45, window.innerWidth/window.innerHeight, 0.1, 200);
camera.position.set(-9, 6, 15);

const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableZoom = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.2;
controls.maxPolarAngle = Math.PI/2 - 0.05;
controls.target.set(0, 1.2, 0);

// Işıklar
scene.add(new THREE.HemisphereLight(0xffffff, 0x606060, 0.9));
const dir = new THREE.DirectionalLight(0xffffff, 1.4);
dir.position.set(6, 12, 8);
scene.add(dir);

// Showroom: zemin
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.25, metalness: 0.35 })
);
floor.rotation.x = -Math.PI/2;
scene.add(floor);

// Arka duvar + yan paneller (koyu showroom)
const wallMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.85, metalness: 0.1 });
const back = new THREE.Mesh(new THREE.BoxGeometry(40, 14, 0.5), wallMat);
back.position.set(0, 7, -11);
scene.add(back);
[-20, 20].forEach((x) => {
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 24), wallMat);
  side.position.set(x, 7, 0);
  scene.add(side);
});

// Aksan şeridi (tier rengi)
const strip = new THREE.Mesh(
  new THREE.BoxGeometry(40, 0.5, 0.1),
  new THREE.MeshStandardMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 1.1 })
);
strip.position.set(0, 12.4, -10.7);
scene.add(strip);

// Galeri adı afişi (canvas texture)
function nameTexture(text, mono) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0,0,cv.width,cv.height);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(40, 70, 120, 120);
  ctx.fillStyle = '#0b0d10';
  ctx.font = 'bold 90px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(mono || 'SA', 100, 132);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px Arial'; ctx.textAlign = 'left';
  ctx.fillText(text || 'Galeri', 200, 132);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const banner = new THREE.Mesh(
  new THREE.PlaneGeometry(20, 5),
  new THREE.MeshBasicMaterial({ map: nameTexture(NAME, MONO), transparent: true })
);
banner.position.set(0, 8.5, -10.6);
scene.add(banner);

// Araçları yükle ve diz
const loader = new GLTFLoader();
const group = new THREE.Group();
scene.add(group);
const spacing = 5;
let loaded = 0;
const total = CARS.length || 1;
CARS.forEach((url, i) => {
  loader.load(url, (gltf) => {
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const footprint = Math.max(size.x, size.z) || 1;
    const scale = 4.2 / footprint;
    model.scale.setScalar(scale);
    const xPos = (i - (total - 1) / 2) * spacing;
    model.position.set(xPos - center.x*scale, -box.min.y*scale, 1 - center.z*scale);
    if (size.z > size.x) model.rotation.y = Math.PI/2;
    group.add(model);
    loaded++;
  }, undefined, () => { loaded++; });
});

function resize(){
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function animate(){
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();
</script>
</body></html>`;
}

export function WebViewGalleryViewer({ carUrls, galleryName = 'Galeri', monogram = 'SA', tier = 1, backgroundColor = '#0e1013' }: Props) {
  const html = useMemo(
    () => buildHtml(carUrls.filter(Boolean), galleryName, monogram, TIER_ACCENT[tier] ?? TIER_ACCENT[1], backgroundColor),
    [carUrls, galleryName, monogram, tier, backgroundColor],
  );
  return (
    <WebView
      originWhitelist={['*']}
      source={{ html }}
      style={{ flex: 1, backgroundColor }}
      scrollEnabled={false}
      bounces={false}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      androidLayerType="hardware"
    />
  );
}
