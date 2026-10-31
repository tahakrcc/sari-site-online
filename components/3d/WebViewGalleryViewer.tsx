import { MODULAR_GALLERY_SCRIPT } from './generated/modularGalleryScript';
import { galleryVisualPackage, galleryVisualState } from '@/shared/galleryVisual';
import type { GalleryBuildingState } from '@/shared/galleryBuilding';
import { CachedModelWebView } from './CachedModelWebView';
import { ENVIRONMENT_MAP_SCRIPT } from './environmentMapScript';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { isAllowedInlineNavigation, safeCssColor, safeInlineJson } from './webViewSecurity';
import type { StudioHandle } from './WebViewVehicleStudio';
import { GALLERY_CAR_HEADING } from '@/data/catalog';
import { GALLERY_ENGINE_SCRIPT } from './generated/webViewVendorScripts';
import { PHOTO_STUDIO_SCENE_SCRIPT } from './generated/photoStudioSceneScript';
import { DEFAULT_VEHICLE_FOOTPRINT, DEFAULT_VEHICLE_MAX_HEIGHT, VEHICLE_CATEGORY_FOOTPRINT, VEHICLE_CATEGORY_MAX_HEIGHT } from '@/shared/vehicleFootprint';

// Native'de galeri 3D'sini WebView içinde three.js ile gösterir: tier'a göre showroom
// binası + yükseltmeyle gelen eklentiler (bayraklar, ek bina, lüks iç mekân, tabela) +
// gerçek vitrin araçları (dokulu glb'ler). three.js RN'de gömülü dokuları yükleyemediği
// için (Image API yok) tüm sahne tam tarayıcı motoru olan WebView'de çalışır.
// GalleryBuilding.tsx (r3f) buraya sadık şekilde port edildi.

type Props = {
  carUrls: string[];
  carCategories?: string[];
  buildingState?: GalleryBuildingState;
  garageUrl?: string;
  garageCategory?: string;
  galleryName?: string;
  monogram?: string;
  tier?: 1 | 2 | 3;
  customizationIds?: string[];
  backgroundColor?: string;
  onPhoto?: (dataUri: string) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
  focusCar?: boolean;
  photoStudio?: boolean;
};

function configuredBuildingPackage(_state?: GalleryBuildingState) { return galleryVisualPackage(); }

function buildHtml(
  carUrls: string[],
  carCategories: string[],
  name: string,
  monogram: string,
  tier: number,
  customizationIds: string[],
  bg: string,
  focusCar = false,
  photoStudio = false,
  buildingState?: GalleryBuildingState,
  garageUrl?: string,
  garageCategory?: string,
): string {
  const safeBg = safeCssColor(bg, '#0e1013');
  const data = safeInlineJson({
    cars: carUrls,
    carCategories,
    categoryFootprints: VEHICLE_CATEGORY_FOOTPRINT,
    defaultFootprint: DEFAULT_VEHICLE_FOOTPRINT,
    categoryMaxHeights: VEHICLE_CATEGORY_MAX_HEIGHT,
    defaultMaxHeight: DEFAULT_VEHICLE_MAX_HEIGHT,
    garageCategory,
    name: name.slice(0, 40),
    mono: (monogram || name.slice(0, 2)).slice(0, 3).toUpperCase(),
    tier,
    cust: customizationIds,
    focusCar,
    photoStudio,
    buildingState: galleryVisualState(buildingState, customizationIds), garageUrl,
    buildingPackage: photoStudio ? null : configuredBuildingPackage(buildingState),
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
<script>${GALLERY_ENGINE_SCRIPT}</script><script>${MODULAR_GALLERY_SCRIPT}</script><script>${photoStudio ? PHOTO_STUDIO_SCENE_SCRIPT : ''}</script>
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
${ENVIRONMENT_MAP_SCRIPT}
scene.environment = createEnvironmentMap(THREE, RoomEnvironment, renderer);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth/window.innerHeight, 0.1, 400);
camera.position.set(0, D.focusCar ? 2.7 : 3.5, D.focusCar ? 10.5 : 16);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false; controls.enableZoom = Boolean(D.focusCar);
controls.autoRotate = false; // otomatik dönme kapalı
controls.rotateSpeed = 0.4; // elle çevirme daha yavaş
controls.enableDamping = true; controls.dampingFactor = 0.1;
controls.minPolarAngle = Math.PI * 0.28;
controls.maxPolarAngle = Math.PI/2 - 0.05;
if(D.photoStudio){controls.minDistance=7.5;controls.maxDistance=11.5;}
controls.target.set(0, D.focusCar ? 1.1 : 2, D.focusCar ? 1 : -6);

scene.add(new THREE.HemisphereLight(0xffffff, 0x505050, 0.7));
const dir = new THREE.DirectionalLight(0xffffff, 1.2);
dir.position.set(6, 14, 10); scene.add(dir);


let modularBuilding=null,galleryEnvironment=null,closed=false;const displayedCars=[];
const ground = new THREE.Mesh(new THREE.BoxGeometry(200,0.1,200), new THREE.MeshStandardMaterial({color:0x151518,roughness:.9,metalness:.2}));
ground.position.y=-.05;scene.add(ground);
if(D.photoStudio){ground.visible=false;scene.background=new THREE.Color('#08090B');scene.add(window.__SA_CREATE_GALLERY_PHOTO_STUDIO__(THREE,D.name));}

// --- vitrin araçları (bina önünde, z=2) ---
const loader = new GLTFLoader();
const spacing = 4.5; const cars = [...(D.cars || [])];const total = cars.length || 1;const garageIndex=D.buildingPackage&&D.garageUrl&&D.buildingState?.garageOwned&&D.buildingState?.equippedCustomizationIds?.includes('annex')?cars.length:-1;if(garageIndex>=0)cars.push(D.garageUrl);
let carsLoaded = 0;
let buildingReady=!D.buildingPackage;
let loadFailed=false,readyReported=false;
function reportReady(){
 if(closed || loadFailed || readyReported || !buildingReady || carsLoaded<cars.length)return;
 requestAnimationFrame(function(){
  if(closed || loadFailed || readyReported)return;
  renderer.render(scene,camera);readyReported=true;
  if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage('READY');
 });
}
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
    const category = i===garageIndex ? D.garageCategory : (D.carCategories||[])[i];
    const defaultFootprint = D.defaultFootprint || 4.2;
    const categoryFootprint = (D.categoryFootprints||{})[category] || defaultFootprint;
    const baseFootprint = i===garageIndex ? 4.4 : D.focusCar ? 6.2 : showcaseFootprint;
    const targetFootprint = Math.min(baseFootprint * categoryFootprint / defaultFootprint, baseFootprint * (total > 1 ? 1.2 : 1.6));
    const maxHeight = (D.categoryMaxHeights||{})[category] || D.defaultMaxHeight || 2.8;
    const scale = Math.min(targetFootprint/foot, maxHeight/(size.y||1));
    model.scale.setScalar(scale);
    const xPos = (i-(total-1)/2)*spacing;
    model.position.set(xPos-center.x*scale, (D.photoStudio ? .12 : 0)-b.min.y*scale, (D.photoStudio ? 0 : D.focusCar ? 1 : 2)-center.z*scale);
    if(closed)return;model.visible=i!==garageIndex||!!modularBuilding;scene.add(model);displayedCars[i]=model;
    if(modularBuilding)positionModularCars();
    carsLoaded += 1;
    if(carsLoaded === cars.length) reportReady();
  }, undefined, ()=>{ if(closed)return;loadFailed=true;window.__report('3D araç yüklenemedi. Tekrar deneyin.'); });
});

function positionModularCars(){
 const plan=modularBuilding.plan;
 displayedCars.forEach((model,i)=>{
   const anchor=i===garageIndex?plan.vehicleAnchors.garage:D.focusCar?plan.photoAnchor:plan.vehicleAnchors.showcase[i];model.visible=true;if(!anchor)return;
   model.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(model),center=b.getCenter(new THREE.Vector3());
   model.position.x+=anchor[0]-center.x;model.position.y+=anchor[1]-b.min.y;model.position.z+=anchor[2]-center.z;
 });
}
if(D.buildingPackage){
 __SA_MODULAR__.loadModularGallery(new GLTFLoader(),D.buildingPackage.assets,D.buildingPackage.resources,D.buildingState,D.name).then(result=>{
  if(closed){result.dispose();return;}modularBuilding=result;scene.add(result.root);positionModularCars();
  ground.visible=false;
  galleryEnvironment=__SA_MODULAR__.addGalleryEnvironment(scene,renderer,dir);
  scene.add(new THREE.HemisphereLight(0xe7f2ff,0x727776,1.8));
  result.root.traverse(o=>{if(o.isMesh){const mats=Array.isArray(o.material)?o.material:[o.material];const glass=mats.some(m=>m?.transparent||m?.transmission>0);o.castShadow=!glass;o.receiveShadow=!glass}});
  const p=result.plan;controls.target.set(p.bounds.center,D.focusCar?1.4:p.bounds.height*.45,D.focusCar?11:0);
  if(D.focusCar){
   camera.position.set(p.bounds.center,3.5,23);
  }else{
   const bounds=new THREE.Box3();
   result.root.updateMatrixWorld(true);
   result.root.traverseVisible(object=>{
    if(!object.isMesh || !object.geometry)return;
    object.geometry.computeBoundingBox();
    bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
   });
   const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
   const halfFov=Math.tan(camera.fov*Math.PI/360);
   const distance=Math.max(size.y/(2*halfFov),size.x/(2*halfFov*camera.aspect))*1.3+size.z*.5;
   controls.target.copy(center);
   camera.position.set(center.x,center.y+distance*.22,center.z+distance);
  }
  controls.update();buildingReady=true;requestRender();reportReady();
 }).catch((error)=>{if(closed)return;loadFailed=true;window.__report('Galeri binası yüklenemedi: '+String(error?.message||error));requestRender();});
}
window.addEventListener('pagehide',()=>{closed=true;modularBuilding?.dispose();
 const materials=new Set();galleryEnvironment?.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)materials.add(o.material)});materials.forEach(m=>m.dispose());
 controls.dispose();renderer.dispose();});
function resize(){ renderer.setSize(window.innerWidth,window.innerHeight); camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); requestRender(); }
window.addEventListener('resize', resize);
let renderFrame = null;
function requestRender(){ if(renderFrame === null && !document.hidden) renderFrame = requestAnimationFrame(render); }
function render(){ renderFrame = null; controls.update(); renderer.render(scene,camera); }
controls.addEventListener('change', requestRender);
document.addEventListener('visibilitychange', function(){
  if(document.hidden){ if(renderFrame !== null) cancelAnimationFrame(renderFrame); renderFrame = null; }
  else requestRender();
});
window.__capture=function(){ renderer.render(scene,camera); return renderer.domElement.toDataURL('image/jpeg',0.88); };
requestRender();
if(!cars.length && !D.focusCar) reportReady();
} catch(e){ window.__report((e&&e.message)||e); }
</script>
</body></html>`;
}

export const WebViewGalleryViewer = forwardRef<StudioHandle, Props>(function WebViewGalleryViewer({ carUrls, carCategories = [], galleryName = 'Galeri', monogram = 'SA', tier = 1, customizationIds = [], backgroundColor = '#0e1013', onPhoto, onReady, onError, focusCar = false, photoStudio = false, buildingState, garageUrl, garageCategory }, ref) {
  const webRef = useRef<WebView>(null);
  const carsKey = JSON.stringify(carUrls.filter(Boolean));
  const categoriesKey = JSON.stringify(carCategories);
  const customizationKey = JSON.stringify(customizationIds);
  const buildingKey = JSON.stringify(buildingState);
  const buildingPackage = useMemo(() => photoStudio ? null : configuredBuildingPackage(buildingState), [buildingKey, photoStudio]);
  const html = useMemo(
    () => buildHtml(JSON.parse(carsKey), JSON.parse(categoriesKey), galleryName, monogram, tier, JSON.parse(customizationKey), backgroundColor, focusCar, photoStudio, buildingState, garageUrl, garageCategory),
    [carsKey, categoriesKey, galleryName, monogram, tier, customizationKey, backgroundColor, focusCar, photoStudio, buildingKey, garageUrl, garageCategory],
  );
  const source = useMemo(() => ({ html }), [html]);
  useImperativeHandle(ref, () => ({
    capture: () => webRef.current?.injectJavaScript(
      "(function(){try{var data=window.__capture&&window.__capture();if(data)window.ReactNativeWebView.postMessage(data);else window.ReactNativeWebView.postMessage('ERR:no-capture');}catch(e){window.ReactNativeWebView.postMessage('ERR:'+e);}})();true;",
    ),
  }));
  return (
    <CachedModelWebView modelUrls={[...carUrls, garageUrl, ...(buildingPackage?.resources.map(r => r.url) ?? [])]} galleryResources={buildingPackage?.resources}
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
