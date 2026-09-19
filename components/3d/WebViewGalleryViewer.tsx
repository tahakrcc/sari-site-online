import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { isAllowedInlineNavigation, safeCssColor, safeInlineJson } from './webViewSecurity';
import type { StudioHandle } from './WebViewVehicleStudio';
import { GALLERY_CAR_HEADING } from '@/data/catalog';
import { GALLERY_ENGINE_SCRIPT } from './generated/webViewVendorScripts';

// Native'de galeri 3D'sini WebView içinde three.js ile gösterir: tier'a göre showroom
// binası + yükseltmeyle gelen eklentiler (bayraklar, ek bina, lüks iç mekân, tabela) +
// gerçek vitrin araçları (dokulu glb'ler). three.js RN'de gömülü dokuları yükleyemediği
// için (Image API yok) tüm sahne tam tarayıcı motoru olan WebView'de çalışır.
// GalleryBuilding.tsx (r3f) buraya sadık şekilde port edildi.

type Props = {
  carUrls: string[];
  galleryName?: string;
  monogram?: string;
  tier?: 1 | 2 | 3;
  customizationIds?: string[];
  backgroundColor?: string;
  onPhoto?: (dataUri: string) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
  focusCar?: boolean;
};

function buildHtml(
  carUrls: string[],
  name: string,
  monogram: string,
  tier: number,
  customizationIds: string[],
  bg: string,
  focusCar = false,
): string {
  const safeBg = safeCssColor(bg, '#0e1013');
  const data = safeInlineJson({
    cars: carUrls,
    name: name.slice(0, 40),
    mono: (monogram || name.slice(0, 2)).slice(0, 3).toUpperCase(),
    tier,
    cust: customizationIds,
    focusCar,
    carHeading: GALLERY_CAR_HEADING,
  });
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob: https:; connect-src https: blob: data:; worker-src blob:">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${safeBg}}#c{width:100%;height:100%;display:block}#err{position:absolute;top:0;left:0;right:0;color:#f88;font:11px monospace;white-space:pre-wrap;padding:8px;z-index:9}</style>
<script>
window.__report=function(m){var d=document.getElementById('err');if(d)d.textContent=String(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage('ERR:'+m);};
window.addEventListener('error',function(e){window.__report((e&&e.message)||(e&&e.error)||'error');});
window.addEventListener('unhandledrejection',function(e){window.__report('promise: '+((e&&e.reason&&e.reason.message)||e.reason));});
</script>
<script>${GALLERY_ENGINE_SCRIPT}</script>
</head><body>
<div id="err"></div>
<canvas id="c"></canvas>
<script>
try {
const THREE = window.__SA_THREE__;
const GLTFLoader = window.__SA_GLTFLoader__;
const OrbitControls = window.__SA_OrbitControls__;
const RoomEnvironment = window.__SA_RoomEnvironment__;
const D = ${data};
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color('${safeBg}');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(45, window.innerWidth/window.innerHeight, 0.1, 400);
camera.position.set(0, D.focusCar ? 2.7 : 3.5, D.focusCar ? 10.5 : 16);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false; controls.enableZoom = Boolean(D.focusCar);
controls.autoRotate = false; // otomatik dönme kapalı
controls.rotateSpeed = 0.4; // elle çevirme daha yavaş
controls.enableDamping = true; controls.dampingFactor = 0.1;
controls.minPolarAngle = Math.PI * 0.28;
controls.maxPolarAngle = Math.PI/2 - 0.05;
controls.target.set(0, D.focusCar ? 1.1 : 2, D.focusCar ? 1 : -6);

scene.add(new THREE.HemisphereLight(0xffffff, 0x505050, 0.7));
const dir = new THREE.DirectionalLight(0xffffff, 1.2);
dir.position.set(6, 14, 10); scene.add(dir);

// --- yardımcılar ---
function mat(color, rough, metal, opts){
  opts = opts || {};
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (opts.emissive){ m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.ei || 1; }
  if (opts.transparent){ m.transparent = true; m.opacity = opts.opacity != null ? opts.opacity : 1; }
  return m;
}
function box(w,h,d,material){ return new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material); }
function at(mesh,x,y,z){ mesh.position.set(x,y,z); return mesh; }
function textPlane(text, w, h, fontSize, color, bgc){
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024*h/w);
  const ctx = cv.getContext('2d');
  if (bgc){ ctx.fillStyle = bgc; ctx.fillRect(0,0,cv.width,cv.height); }
  ctx.fillStyle = color; ctx.font = 'bold ' + Math.round(cv.height*0.5) + 'px Arial';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(text, cv.width/2, cv.height/2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}

const glassMat = () => { const m = new THREE.MeshPhysicalMaterial({ color:0xc6e2ff, transmission:0.9, roughness:0.05, metalness:0.4, clearcoat:1, ior:1.5, transparent:true }); return m; };
const wallMat = () => mat(0x1f2124, 0.8, 0.2);
const roofMat = () => mat(0x111214, 0.6, 0.5);
const pillarMat = () => mat(0x15171a, 0.7, 0.4);
const frameMat = () => mat(0x0a0b0c, 0.5, 0.8);

// --- showroom (tier boyutları) ---
const TIERS = { 1:{w:12,h:3.5,d:6,cols:3,second:false}, 2:{w:18,h:4,d:8,cols:4,second:false}, 3:{w:24,h:6,d:10,cols:6,second:true} };
const T = TIERS[D.tier] || TIERS[1];
const w=T.w,h=T.h,d=T.d,cols=T.cols; const w2=w/2,h2=h/2,d2=d/2; const cust=D.cust||[];

// zemin
const ground = box(200,0.1,200, mat(0x151518,0.9,0.2)); ground.position.y=-0.05; scene.add(ground);

// bina grubu: dış -5, showroom -d/2
const building = new THREE.Group(); building.position.z = -5; scene.add(building);
const sr = new THREE.Group(); sr.position.z = -d/2; building.add(sr);

sr.add(at(box(w,0.02,d, mat(0xc0c5ce,0.2,0.1)), 0,0.01,0));
sr.add(at(box(w,h,0.5, wallMat()), 0,h2,-d2));
sr.add(at(box(0.5,h,d, wallMat()), -w2,h2,0));
sr.add(at(box(0.5,h,d, wallMat()), w2,h2,0));
sr.add(at(box(w+1,0.5,d+1, roofMat()), 0,h,0));
sr.add(at(box(w+1,0.5,3, roofMat()), 0,h,d2+1.5));
sr.add(at(box(0.8,h,0.8, pillarMat()), -w2,h2,d2));
sr.add(at(box(0.8,h,0.8, pillarMat()), w2,h2,d2));
sr.add(at(box(w-0.5,h-0.2,0.1, glassMat()), 0,h2,d2-0.2));
sr.add(at(box(w,0.15,0.2, frameMat()), 0,0.2,d2-0.2));
if (T.second) sr.add(at(box(w,0.3,0.2, frameMat()), 0,h/2,d2-0.2));
sr.add(at(box(w,0.2,0.2, frameMat()), 0,h-0.2,d2-0.2));
for (let i=0;i<cols-1;i++) sr.add(at(box(0.15,h,0.2, frameMat()), -w2+(i+1)*(w/cols),h2,d2-0.2));
// resepsiyon
const desk = box(3,1,0.8, mat(0x3d2b1f,0.8,0.1)); desk.position.set(0,0.5,-d2+2); sr.add(desk);
// tabela arka plaka + isim
sr.add(at(box(w*0.4,1.2,0.2, mat(0x111111,0.8,0.1)), 0,h+0.8,d2+1.6));
const sign = textPlane(D.name.toUpperCase(), Math.min(w*0.4,10), 1.0, 0, '#ffffff', null);
sign.position.set(0,h+0.8,d2+1.75); sr.add(sign);
// iç ışıklar
const pl1 = new THREE.PointLight(0xfff8e7, 2.2, d*1.5); pl1.position.set(0,h-1,-d2/2); sr.add(pl1);

// --- yükseltme eklentileri ---
if (cust.includes('luxury-interior')){
  const carpet = box(w*0.72,0.05,d*0.58, mat(0x8B6B45,0.62,0)); carpet.position.set(0,0.035,-0.4); sr.add(carpet);
  [-1,1].forEach(s=>{ const sofa=box(2.1,0.7,0.9, mat(0xD4B15E,0.7,0)); sofa.position.set(s*w*0.28,0.42,-d2+2.4); sr.add(sofa); });
}
if (cust.includes('flag-pair')){
  [-1,1].forEach(s=>{
    const g = new THREE.Group(); g.position.set(s*(w2+2),0,d2+2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.1,h*1.5,16), mat(0x888888,0.2,0.9));
    pole.position.y=h*0.75; g.add(pole);
    const flag = box(0.05,3.2,1.0, mat(0x1a1c1e,0.8,0.1)); flag.position.set(0,h*1.5-1.6,0.5); g.add(flag);
    const ft = textPlane(D.name, 1.0, 3.0, 0, '#ffffff', null); ft.rotation.y = Math.PI/2; ft.position.set(0.04,h*1.5-1.6,0.5); g.add(ft);
    sr.add(g);
  });
}
if (cust.includes('roof-flag')){
  const g = new THREE.Group(); g.position.set(0,h+0.4,-d2*0.2);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.08,3.2,12), mat(0xA9ADB2,0.3,0.85)); pole.position.y=1.6; g.add(pole);
  const banner = box(1.7,0.9,0.05, mat(0xFFD329,0.55,0.1)); banner.position.set(0.85,2.65,0); g.add(banner);
  const mt = textPlane(D.mono, 1.5,0.8, 0, '#111214', null); mt.position.set(0.85,2.65,0.031); g.add(mt);
  sr.add(g);
}
if (cust.includes('annex')){
  const g = new THREE.Group(); g.position.set(w2+4.4,0,-0.4);
  g.add(at(box(6.2,2.7,d*0.72, mat(0x202328,0.65,0.1)), 0,1.35,0));
  g.add(at(box(5.55,2.25,0.08, glassMat()), 0,1.35,d*0.36+0.03));
  g.add(at(box(6.5,0.25,d*0.78, roofMat()), 0,2.85,0));
  sr.add(g);
}

// --- vitrin araçları (bina önünde, z=2) ---
const loader = new GLTFLoader();
const spacing = 4.5; const cars = D.cars || []; const total = cars.length || 1;
let carsLoaded = 0;
function reportReady(){ requestAnimationFrame(function(){renderer.render(scene,camera);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage('READY');}); }
const showcaseFootprint = total === 1 ? 6.4 : total === 2 ? 5.2 : 4.4;
cars.forEach((url,i)=>{
  loader.load(url, (gltf)=>{
    const model = gltf.scene;
    let b = new THREE.Box3().setFromObject(model);
    let size = b.getSize(new THREE.Vector3());

    // VehicleModel ile aynı yön kuralı: önce bütün modellerin uzun eksenini X'e
    // getir, sonra vitrinin sabit üç çeyrek açısını uygula. Böylece Meshy'den
    // farklı eksenlerde gelen araçlar vitrinde aynı yönde durur.
    model.rotation.y = (size.z > size.x ? Math.PI/2 : 0) + D.carHeading;
    model.updateMatrixWorld(true);

    // Döndürülmüş sınırları yeniden ölç. Eski sınırlara göre merkezlemek bazı
    // modelleri yana kaydırıyor ve aracın yatay durduğu izlenimini veriyordu.
    b = new THREE.Box3().setFromObject(model);
    size = b.getSize(new THREE.Vector3());
    const center = b.getCenter(new THREE.Vector3());
    const foot = Math.max(size.x,size.z)||1;
    const scale = (D.focusCar ? 6.2 : showcaseFootprint)/foot;
    model.scale.setScalar(scale);
    const xPos = (i-(total-1)/2)*spacing;
    model.position.set(xPos-center.x*scale, -b.min.y*scale, (D.focusCar ? 1 : 2)-center.z*scale);
    scene.add(model);
    carsLoaded += 1;
    if(carsLoaded === cars.length) reportReady();
  }, undefined, ()=>{ window.__report('3D araç yüklenemedi. Tekrar deneyin.'); });
});

function resize(){ renderer.setSize(window.innerWidth,window.innerHeight); camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); }
window.addEventListener('resize', resize);
function animate(){ requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); }
window.__capture=function(){ renderer.render(scene,camera); return renderer.domElement.toDataURL('image/jpeg',0.88); };
animate();
if(!cars.length && !D.focusCar) reportReady();
} catch(e){ window.__report((e&&e.message)||e); }
</script>
</body></html>`;
}

export const WebViewGalleryViewer = forwardRef<StudioHandle, Props>(function WebViewGalleryViewer({ carUrls, galleryName = 'Galeri', monogram = 'SA', tier = 1, customizationIds = [], backgroundColor = '#0e1013', onPhoto, onReady, onError, focusCar = false }, ref) {
  const webRef = useRef<WebView>(null);
  const carsKey = JSON.stringify(carUrls.filter(Boolean));
  const customizationKey = JSON.stringify(customizationIds);
  const html = useMemo(
    () => buildHtml(JSON.parse(carsKey), galleryName, monogram, tier, JSON.parse(customizationKey), backgroundColor, focusCar),
    [carsKey, galleryName, monogram, tier, customizationKey, backgroundColor, focusCar],
  );
  const source = useMemo(() => ({ html }), [html]);
  useImperativeHandle(ref, () => ({
    capture: () => webRef.current?.injectJavaScript(
      "(function(){try{var data=window.__capture&&window.__capture();if(data)window.ReactNativeWebView.postMessage(data);else window.ReactNativeWebView.postMessage('ERR:no-capture');}catch(e){window.ReactNativeWebView.postMessage('ERR:'+e);}})();true;",
    ),
  }));
  return (
    <WebView
      ref={webRef}
      originWhitelist={['about:blank']}
      source={source}
      onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)}
      onMessage={(event) => {
        const data = event.nativeEvent.data;
        if (data?.startsWith('data:image')) onPhoto?.(data);
        else if (data === 'READY') onReady?.();
        else if (data?.startsWith('ERR:')) onError?.(data.slice(4));
      }}
      onError={(event) => onError?.(event.nativeEvent.description || '3D önizleme yüklenemedi.')}
      onHttpError={(event) => onError?.(`3D önizleme yüklenemedi (${event.nativeEvent.statusCode}).`)}
      style={{ flex: 1, backgroundColor }}
      scrollEnabled={false}
      bounces={false}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      mixedContentMode="never"
      allowFileAccess={false}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      allowsInlineMediaPlayback
      androidLayerType="hardware"
    />
  );
});
